param(
    [string] $Proof = 'deployments/proof.json',
    [string] $Output = 'artifacts/seatrelist-demo.mp4'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$seatProof = Get-Content -Raw -Encoding UTF8 -LiteralPath $Proof | ConvertFrom-Json
$seatOutputPath = [System.IO.Path]::GetFullPath($Output)
[void][System.IO.Directory]::CreateDirectory((Split-Path -Parent $seatOutputPath))
$seatRender = [System.IO.Path]::GetFullPath((Join-Path 'data' ('video-' + [guid]::NewGuid().ToString('N'))))
[void][System.IO.Directory]::CreateDirectory($seatRender)
$seatVoice = [System.Speech.Synthesis.SpeechSynthesizer]::new()
$seatEnglish = $seatVoice.GetInstalledVoices() | Where-Object {
    $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en'
} | Select-Object -First 1
if (-not $seatEnglish) { throw 'Install one English system voice to render narration.' }
$seatVoice.SelectVoice($seatEnglish.VoiceInfo.Name)
$seatVoice.Rate = 0

$seatOfferOne = @($seatProof.evidence | Where-Object { $_.offers.Count -gt 0 })[0]
$seatOfferTwo = @($seatProof.evidence | Where-Object { $_.offers.Count -gt 0 })[1]
$seatPrimary = @($seatProof.payments | Where-Object kind -eq 'primary')[0]
$seatResale = @($seatProof.payments | Where-Object kind -eq 'resale')[0]
$seatAdmission = @($seatProof.evidence | Where-Object { $_.checkIns.Count -gt 0 })[0]
if (-not ($seatProof.assertions.workerRestarted -and $seatOfferOne -and $seatOfferTwo -and $seatResale -and $seatAdmission)) {
    throw 'Demo proof is missing the completed Aevum flow.'
}

$seatScenes = @(
    @{
        Title = 'SeatRelist'
        Body = @('Ticket resale at the original price', 'QDay Aevum Testnet  |  Chain 44005', 'One real run with confirmed public receipts')
        Narration = 'SeatRelist gives people on a waitlist a chance to buy a ticket when someone can no longer attend. The resale pays the seller and moves the right to enter.'
    },
    @{
        Title = 'A buys the last General ticket'
        Body = @('A pays the organizer 2 tUSD8.', 'PrimaryPurchased  |  Ticket #1  |  General', $seatPrimary.hash)
        Narration = 'Our General category has one seat. A pays the organizer two units of test U S D eight. The contract creates ticket number one. When A lists it, A still holds the ticket.'
    },
    @{
        Title = 'The waitlist advances after expiry'
        Body = @('Offer 1 to B expires. B pays 0 tUSD8.', $seatOfferOne.hash, 'The restarted worker assigns offer 2 to C.', $seatOfferTwo.hash)
        Narration = 'B gets the first reservation. The worker restarts and reconciles the pending transaction from its journal. B lets the offer expire, and no payment is taken. The worker offers the same ticket to C.'
    },
    @{
        Title = 'One transaction pays and transfers'
        Body = @('Transfer       C to A  |  2 tUSD8', 'TicketResold   Ticket #1  |  New holder C  |  Version 2', $seatResale.hash)
        Narration = 'C accepts the offer at its original price. The receipt contains a two unit transfer directly from C to A, and a ticket resale event naming C as the new holder. The contract updates both together.'
    },
    @{
        Title = 'The gate admits C once'
        Body = @("A's old permit returns InvalidCheckInPermit.", 'TicketCheckedIn  |  Holder C  |  Version 2', 'A repeat attempt returns AlreadyCheckedIn.', $seatAdmission.hash)
        Narration = 'The gate checks a signed permit for that ticket, contract, and ownership version. A cannot use the old permit. The gate admits C, and a retry is rejected. The two rejected attempts were simulated.'
    },
    @{
        Title = 'Reconcile from public receipts'
        Body = @('Primary to organizer  +2 tUSD8', 'Resale to A           +2 tUSD8', 'Ticket holder C  |  Checked in  |  Verified SeatRelist contract', $seatProof.deployment.address, 'Replay with the SeatRelist CLI or Docker.')
        Narration = 'The report independently matches each payment to its token transfer. The organizer received two for the initial purchase. A received two for the resale. Read the receipts on the Q Day explorer or replay them using the SeatRelist application.'
    }
)

$seatAssHeader = @'
[Script Info]
ScriptType: v4.00+
PlayResX: 1280
PlayResY: 720
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Brand,Segoe UI,27,&H00C8DD63,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,1,0,1,0,0,7,0,0,0,1
Style: Title,Segoe UI,56,&H00F7F4EF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1
Style: Body,Segoe UI,32,&H00EAD9CB,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1
Style: Hash,Consolas,24,&H00C8DD63,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1
Style: Footer,Segoe UI,24,&H00B09D87,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
'@

Push-Location -LiteralPath $seatRender
try {
    $seatClips = @()
    for ($seatIndex = 0; $seatIndex -lt $seatScenes.Count; $seatIndex++) {
        $seatScene = $seatScenes[$seatIndex]
        $seatBase = "scene-$seatIndex"
        $seatWav = "$seatBase.wav"
        $seatAss = "$seatBase.ass"
        $seatClip = "$seatBase.mp4"
        $seatVoice.SetOutputToWaveFile((Join-Path $seatRender $seatWav))
        $seatVoice.Speak($seatScene.Narration)
        $seatVoice.SetOutputToNull()
        $seatTiming = (& ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 $seatWav)
        if ($LASTEXITCODE -ne 0) { throw 'Could not read the narration duration.' }
        $seatDuration = [Math]::Ceiling([double]::Parse($seatTiming, [Globalization.CultureInfo]::InvariantCulture) + 2)
        $seatLines = @(
            'Dialogue: 0,0:00:00.00,0:02:00.00,Brand,,0,0,0,,{\pos(76,72)}SEATRELIST  /  AEVUM BUILDER CHALLENGE'
            "Dialogue: 0,0:00:00.00,0:02:00.00,Title,,0,0,0,,{\pos(76,186)}$($seatScene.Title)"
        )
        $seatY = 310
        foreach ($seatLine in $seatScene.Body) {
            $seatStyle = if ($seatLine -match '^0x[a-fA-F0-9]+$') { 'Hash' } else { 'Body' }
            $seatLines += "Dialogue: 0,0:00:00.00,0:02:00.00,$seatStyle,,0,0,0,,{\pos(76,$seatY)}$seatLine"
            $seatY += 53
        }
        $seatLines += 'Dialogue: 0,0:00:00.00,0:02:00.00,Footer,,0,0,0,,{\pos(76,650)}QDay Aevum Testnet  |  explorer-test.qday.info'
        [System.IO.File]::WriteAllLines((Join-Path $seatRender $seatAss), @($seatAssHeader) + $seatLines)
        & ffmpeg -hide_banner -loglevel error -y -f lavfi -i "color=c=0x111821:s=1280x720:r=24:d=$seatDuration" -i $seatWav -vf "drawbox=x=76:y=138:w=1128:h=2:color=0x506a7a:t=fill,ass=$seatAss" -af 'apad' -t $seatDuration -c:v libx264 -preset veryfast -crf 19 -pix_fmt yuv420p -c:a aac -b:a 128k $seatClip
        if ($LASTEXITCODE -ne 0) { throw "FFmpeg could not render scene $seatIndex." }
        $seatClips += "file '$seatClip'"
    }
    [System.IO.File]::WriteAllLines((Join-Path $seatRender 'clips.txt'), $seatClips)
    & ffmpeg -hide_banner -loglevel error -y -f concat -safe 1 -i clips.txt -c copy -movflags +faststart $seatOutputPath
    if ($LASTEXITCODE -ne 0) { throw 'FFmpeg could not assemble the demo.' }
    Get-Item -LiteralPath $seatOutputPath | Select-Object FullName, Length
} finally {
    Pop-Location
    $seatVoice.Dispose()
}

param(
    [ValidateSet('addresses', 'demo', 'showcase', 'service', 'admin', 'product-test', 'public-standby', 'public-push', 'cloud-secrets', 'escrow-demo', 'agent-registry', 'judge-showcase', 'judge-secrets', 'judge-proof', 'judge-fork-service')]
    [string] $Action = 'addresses',
    [string] $ProofPath = 'data/demo-proof.json',
    [string] $EventName,
    [ValidateSet('gate-role', 'queue-operator')]
    [string] $AdminCommand,
    [string] $EventAddress,
    [string] $RoleAddress,
    [ValidateSet('enable', 'disable')]
    [string] $GateAction
)

$ErrorActionPreference = 'Stop'
if ($Action -eq 'product-test' -and -not $PSBoundParameters.ContainsKey('ProofPath')) {
    $ProofPath = 'data/product-proof.json'
}
Add-Type -AssemblyName System.Security
$seatAppData = [Environment]::GetFolderPath('LocalApplicationData')
$seatWalletDir = Join-Path $seatAppData 'SeatRelist\aevum-testnet'
if (-not (Test-Path -LiteralPath (Join-Path $seatWalletDir 'deployer.json') -PathType Leaf)) {
    $seatLegacyDir = Join-Path $seatAppData 'SeatRelay\aevum-testnet'
    if (Test-Path -LiteralPath (Join-Path $seatLegacyDir 'deployer.json') -PathType Leaf) { $seatWalletDir = $seatLegacyDir }
}
$seatCast = (Get-Command cast.exe -ErrorAction Stop).Source
$seatScope = [System.Security.Cryptography.DataProtectionScope]::CurrentUser
$seatRoles = [ordered]@{
    'deployer' = 'SEATRELIST_DEPLOYER_KEY'
    'seller' = 'SEATRELIST_SELLER_KEY'
    'expired-buyer' = 'SEATRELIST_EXPIRED_BUYER_KEY'
    'buyer' = 'SEATRELIST_BUYER_KEY'
    'operator' = 'SEATRELIST_OPERATOR_KEY'
    'gate' = 'SEATRELIST_GATE_KEY'
    'backup-gate' = 'SEATRELIST_BACKUP_GATE_KEY'
    'relayer' = 'SEATRELIST_RELAYER_KEY'
    'agent' = 'SEATRELIST_AGENT_KEY'
    'judge-seller' = 'SEATRELIST_JUDGE_SELLER_KEY'
    'judge-operator' = 'SEATRELIST_JUDGE_OPERATOR_KEY'
    'judge-buyer' = 'SEATRELIST_JUDGE_BUYER_KEY'
}

function Invoke-SeatWalletCast([string] $command, [string] $password, [string] $passwordVariable) {
    $seatProcessInfo = [System.Diagnostics.ProcessStartInfo]::new()
    $seatProcessInfo.FileName = $seatCast
    $seatProcessInfo.Arguments = $command
    $seatProcessInfo.UseShellExecute = $false
    $seatProcessInfo.CreateNoWindow = $true
    $seatProcessInfo.RedirectStandardOutput = $true
    $seatProcessInfo.RedirectStandardError = $true
    $seatProcessInfo.RedirectStandardInput = $true
    $seatProcessInfo.EnvironmentVariables[$passwordVariable] = $password
    $seatProcess = [System.Diagnostics.Process]::Start($seatProcessInfo)
    try {
        $seatProcess.StandardInput.Close()
        $seatStdout = $seatProcess.StandardOutput.ReadToEndAsync()
        $seatStderr = $seatProcess.StandardError.ReadToEndAsync()
        if (-not $seatProcess.WaitForExit(20000)) {
            $seatProcess.Kill()
            throw 'Cast wallet command timed out.'
        }
        if ($seatProcess.ExitCode -ne 0) {
            throw "Cast wallet command failed ($($seatProcess.ExitCode)). Check the encrypted keystore and DPAPI files."
        }
        return $seatStdout.GetAwaiter().GetResult()
    } finally {
        $seatProcessInfo.EnvironmentVariables.Remove($passwordVariable)
        $seatProcess.Dispose()
    }
}

function Read-SeatWallet([string] $role, [bool] $requireKey) {
    $seatKeyStore = Join-Path $seatWalletDir "$role.json"
    $seatPasswordFile = Join-Path $seatWalletDir "$role-password.dpapi"
    $seatHasKey = Test-Path -LiteralPath $seatKeyStore -PathType Leaf
    if (-not (Test-Path -LiteralPath $seatPasswordFile -PathType Leaf)) {
        if ($seatHasKey -or $role -eq 'deployer') { throw "Missing DPAPI password for $role." }
        $seatRandom = New-Object byte[] 32
        $seatRng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $seatRng.GetBytes($seatRandom) } finally { $seatRng.Dispose() }
        $seatBytes = [System.Text.Encoding]::UTF8.GetBytes([Convert]::ToBase64String($seatRandom))
        try {
            $seatProtected = [System.Security.Cryptography.ProtectedData]::Protect($seatBytes, $null, $seatScope)
            $seatFile = [System.IO.File]::Open($seatPasswordFile, [System.IO.FileMode]::CreateNew)
            try { $seatFile.Write($seatProtected, 0, $seatProtected.Length) } finally { $seatFile.Dispose() }
        } finally {
            [Array]::Clear($seatRandom, 0, $seatRandom.Length)
            [Array]::Clear($seatBytes, 0, $seatBytes.Length)
        }
    }

    if (-not $seatHasKey -and $role -eq 'deployer') { throw 'Existing deployer keystore is missing.' }
    $seatBytes = [System.Security.Cryptography.ProtectedData]::Unprotect(
        [System.IO.File]::ReadAllBytes($seatPasswordFile), $null, $seatScope
    )
    try {
        $seatPassword = [System.Text.Encoding]::UTF8.GetString($seatBytes)
        if (-not $seatHasKey) {
            $null = Invoke-SeatWalletCast "wallet new --color never `"$seatWalletDir`" $role.json" $seatPassword 'CAST_PASSWORD'
        }
        $seatMetadata = Get-Content -Raw -Encoding UTF8 -LiteralPath $seatKeyStore | ConvertFrom-Json
        if ($seatMetadata.version -ne 3 -or -not $seatMetadata.crypto.ciphertext) {
            throw "Invalid encrypted keystore for $role."
        }
        if (-not $requireKey -and $seatMetadata.address -match '^(0x)?[a-fA-F0-9]{40}$') {
            return '0x' + ($seatMetadata.address -replace '^0x', '')
        }
        $seatOutput = Invoke-SeatWalletCast "wallet decrypt-keystore --color never --keystore-dir `"$seatWalletDir`" $role.json" $seatPassword 'CAST_UNSAFE_PASSWORD'
        $seatPrivateKey = [regex]::Match($seatOutput, '(?i)(?:0x)?[\da-f]{64}(?![\da-f])')
        if (-not $seatPrivateKey.Success) { throw "Cast did not return a key for $role." }
        $seatKey = '0x' + ($seatPrivateKey.Value -replace '^0x', '')
        if ($requireKey) { return $seatKey }

        $seatPrevious = [Environment]::GetEnvironmentVariable('SEATRELIST_ADDRESS_KEY', 'Process')
        try {
            [Environment]::SetEnvironmentVariable('SEATRELIST_ADDRESS_KEY', $seatKey, 'Process')
            $seatPublic = & node -e "import('viem/accounts').then(({privateKeyToAccount}) => console.log(privateKeyToAccount(process.env.SEATRELIST_ADDRESS_KEY).address))"
            if ($LASTEXITCODE -ne 0 -or $seatPublic -notmatch '^0x[a-fA-F0-9]{40}$') { throw "Could not derive $role address." }
            return $seatPublic
        } finally {
            [Environment]::SetEnvironmentVariable('SEATRELIST_ADDRESS_KEY', $seatPrevious, 'Process')
        }
    } finally {
        [Array]::Clear($seatBytes, 0, $seatBytes.Length)
        $seatPassword = $null
    }
}

if (-not (Test-Path -LiteralPath $seatWalletDir -PathType Container)) { throw 'Encrypted deployer directory is missing.' }
if ($Action -eq 'addresses') {
    foreach ($seatRole in $seatRoles.Keys) {
        if ($seatRole -like 'judge-*' -and -not (Test-Path -LiteralPath (Join-Path $seatWalletDir "$seatRole.json"))) { continue }
        "$seatRole $(Read-SeatWallet $seatRole $false)"
    }
    exit 0
}

$seatSavedEnvironment = @{}
try {
    $seatExistingRoles = $seatRoles.Keys | Where-Object { $_ -ne 'agent' -and $_ -notlike 'judge-*' }
    $seatUseRoles = switch ($Action) {
        'agent-registry' { @('deployer', 'agent') }
        'judge-showcase' { @('deployer', 'seller', 'judge-seller', 'judge-operator', 'judge-buyer') }
        'judge-secrets' { @('judge-operator') }
        'judge-proof' { @('judge-buyer', 'agent') }
        'judge-fork-service' { @('judge-operator', 'relayer') }
        'cloud-secrets' { @('operator', 'relayer') }
        'public-standby' { @('deployer', 'seller', 'buyer') }
        'public-push' { @('buyer') }
        'service' { @('operator', 'relayer') }
        'admin' { @('deployer') }
        'escrow-demo' { $seatExistingRoles | Where-Object { $_ -ne 'backup-gate' } }
        'product-test' { $seatExistingRoles }
        'showcase' { $seatExistingRoles | Where-Object { $_ -ne 'relayer' } }
        'demo' { $seatExistingRoles | Where-Object { $_ -ne 'relayer' } }
        default { $seatExistingRoles }
    }
    foreach ($seatRole in $seatUseRoles) {
        $seatVariable = $seatRoles[$seatRole]
        $seatSavedEnvironment[$seatVariable] = [Environment]::GetEnvironmentVariable($seatVariable, 'Process')
        [Environment]::SetEnvironmentVariable($seatVariable, (Read-SeatWallet $seatRole $true), 'Process')
    }
    if ($Action -eq 'cloud-secrets') {
        $seatConfig = @{ SEATRELIST_OPERATOR_KEY = $env:SEATRELIST_OPERATOR_KEY; SEATRELIST_RELAYER_KEY = $env:SEATRELIST_RELAYER_KEY }
        $seatConfig | ConvertTo-Json -Compress | pnpm exec wrangler secret bulk
    } elseif ($Action -eq 'judge-showcase') {
        & node scripts/judge-showcase.mjs
    } elseif ($Action -eq 'judge-proof') {
        & node service/test/showcase-checkout.mjs
    } elseif ($Action -eq 'judge-fork-service') {
        $seatRpc = [Uri]$env:SEATRELIST_RPC
        if (-not $seatRpc.IsLoopback) { throw 'Use a loopback Aevum fork for judge-fork-service' }
        $seatForkDir = "data/judge-showcase-fork-$($seatRpc.Port)"
        foreach ($seatSetting in @('SEATRELIST_OPERATOR_KEY','SEATRELIST_SHOWCASE_RETURNS','SEATRELIST_DEPLOYMENTS','SEATRELIST_DB','SEATRELIST_AGENT_REGISTRY')) {
            $seatSavedEnvironment[$seatSetting] = [Environment]::GetEnvironmentVariable($seatSetting, 'Process')
        }
        $env:SEATRELIST_OPERATOR_KEY = $env:SEATRELIST_JUDGE_OPERATOR_KEY
        $env:SEATRELIST_SHOWCASE_RETURNS = Get-Content -Raw -Encoding UTF8 -LiteralPath "$seatForkDir/returns.json"
        $env:SEATRELIST_DEPLOYMENTS = "$seatForkDir/manifest.json"
        $env:SEATRELIST_DB = "$seatForkDir/desk.sqlite"
        $env:SEATRELIST_AGENT_REGISTRY = (Get-Content -Raw -LiteralPath 'deployments/agent-registry.json' | ConvertFrom-Json).address
        & node dist/service/src/main.js
    } elseif ($Action -eq 'judge-secrets') {
        $seatInventory = Get-Content -Raw -Encoding UTF8 -LiteralPath 'data/judge-showcase/returns.json'
        $seatSecretList = & pnpm exec wrangler secret list
        if ($LASTEXITCODE -ne 0) { throw 'Could not read the Worker secret names' }
        $seatConfig = @{ SEATRELIST_SHOWCASE_RETURNS = $seatInventory.Trim() }
        if ('SEATRELIST_OPERATOR_KEYS' -notin (($seatSecretList -join "`n" | ConvertFrom-Json).name)) {
            $seatConfig['SEATRELIST_OPERATOR_KEYS'] = ConvertTo-Json -Compress -InputObject @($env:SEATRELIST_JUDGE_OPERATOR_KEY)
        }
        $seatConfig | ConvertTo-Json -Compress | pnpm exec wrangler secret bulk
    } elseif ($Action -eq 'agent-registry') {
        & node scripts/deploy-agent-registry.mjs
    } elseif ($Action -eq 'public-push') {
        & node service/test/public-push.mjs
    } elseif ($Action -eq 'public-standby') {
        if ($PSBoundParameters.ContainsKey('ProofPath')) {
            $seatSavedEnvironment['SEATRELIST_BROWSER_PROOF'] = $env:SEATRELIST_BROWSER_PROOF
            $env:SEATRELIST_BROWSER_PROOF = $ProofPath
        }
        & node service/test/public-standby.mjs
    } elseif ($Action -eq 'service') {
        & node dist/service/src/main.js
    } elseif ($Action -eq 'product-test') {
        $seatSavedEnvironment['SEATRELIST_BROWSER_CHAIN'] = [Environment]::GetEnvironmentVariable('SEATRELIST_BROWSER_CHAIN', 'Process')
        $seatSavedEnvironment['SEATRELIST_BROWSER_PROOF'] = [Environment]::GetEnvironmentVariable('SEATRELIST_BROWSER_PROOF', 'Process')
        [Environment]::SetEnvironmentVariable('SEATRELIST_BROWSER_CHAIN', '44005', 'Process')
        [Environment]::SetEnvironmentVariable('SEATRELIST_BROWSER_PROOF', $ProofPath, 'Process')
        & node --test service/test/browser.mjs
    } elseif ($Action -eq 'escrow-demo') {
        & node dist/service/src/cli.js escrow-demo
    } elseif ($Action -eq 'admin') {
        & node dist/service/src/cli.js $AdminCommand $EventAddress $RoleAddress $GateAction
    } elseif ($Action -eq 'showcase') {
        & node dist/service/src/cli.js showcase $EventName
    } else {
        & node dist/service/src/cli.js demo $ProofPath $EventName
    }
    $seatExit = $LASTEXITCODE
} finally {
    foreach ($seatVariable in $seatSavedEnvironment.Keys) {
        [Environment]::SetEnvironmentVariable($seatVariable, $seatSavedEnvironment[$seatVariable], 'Process')
    }
}
exit $seatExit

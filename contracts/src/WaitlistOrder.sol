// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @dev A min-heap of unique, nonzero keys. Removing a key preserves the order of the others.
library WaitlistOrder {
    struct Queue {
        uint256[] ids;
        mapping(uint256 id => uint256) positions;
    }

    function first(Queue storage queue) internal view returns (uint256) {
        return queue.ids.length == 0 ? 0 : queue.ids[0];
    }

    function second(Queue storage queue) internal view returns (uint256) {
        uint256 length = queue.ids.length;
        if (length < 2) return 0;
        uint256 left = queue.ids[1];
        if (length == 2) return left;
        uint256 right = queue.ids[2];
        return left < right ? left : right;
    }

    function insert(Queue storage queue, uint256 id) internal {
        uint256 index = queue.ids.length;
        queue.ids.push(id);
        _place(queue, index, id);
    }

    function remove(Queue storage queue, uint256 id) internal {
        uint256 index = queue.positions[id] - 1;
        uint256 lastIndex = queue.ids.length - 1;
        uint256 last = queue.ids[lastIndex];
        queue.ids.pop();
        delete queue.positions[id];
        if (index != lastIndex) _place(queue, index, last);
    }

    function _place(Queue storage queue, uint256 index, uint256 id) private {
        if (index != 0 && queue.ids[(index - 1) / 2] > id) {
            while (index != 0) {
                uint256 parent = (index - 1) / 2;
                uint256 parentId = queue.ids[parent];
                if (parentId < id) break;
                _write(queue, index, parentId);
                index = parent;
            }
        } else {
            uint256 length = queue.ids.length;
            while (2 * index + 1 < length) {
                uint256 child = 2 * index + 1;
                if (child + 1 < length && queue.ids[child + 1] < queue.ids[child]) ++child;
                uint256 childId = queue.ids[child];
                if (childId > id) break;
                _write(queue, index, childId);
                index = child;
            }
        }
        _write(queue, index, id);
    }

    function _write(Queue storage queue, uint256 index, uint256 id) private {
        queue.ids[index] = id;
        queue.positions[id] = index + 1;
    }
}

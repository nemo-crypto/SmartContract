// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Credits} from "./Credits.sol";

/// @notice 使用累计额结转小数，避免拆成多次小额付款改变最终分成。
contract Splitter is Credits {
    address public immutable author;
    address public immutable partner;
    uint256 public immutable authorBps;
    uint256 public received;

    constructor(address a, address b, uint16 bps) {
        require(a != address(0) && b != address(0) && a != b, "invalid roles");
        require(bps > 0 && bps < 10000, "invalid bps");
        author = a;
        partner = b;
        authorBps = bps;
    }

    function deposit() external payable {
        require(msg.value > 0, "empty");
        uint256 beforeShare = received * authorBps / 10000;
        received += msg.value;
        uint256 delta = received * authorBps / 10000 - beforeShare;
        _credit(author, delta);
        _credit(partner, msg.value - delta);
    }
}

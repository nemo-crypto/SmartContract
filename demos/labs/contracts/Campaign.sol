// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Credits} from "./Credits.sol";

/// @notice 截止后按累计出资判定，每人独立办理退款。
contract Campaign is Credits {
    address public immutable creator = msg.sender;
    uint256 public immutable goal;
    uint256 public immutable end;
    uint256 public raised;
    bool public released;
    mapping(address => uint256) public pledged;
    event Pledged(address indexed backer, uint256 amount);

    constructor(uint256 target, uint32 duration) {
        require(target > 0 && duration > 0, "invalid terms");
        goal = target;
        end = block.timestamp + duration;
    }

    function pledge() external payable {
        require(block.timestamp < end, "closed");
        require(msg.value > 0, "empty");
        pledged[msg.sender] += msg.value;
        raised += msg.value;
        emit Pledged(msg.sender, msg.value);
    }

    function release() external {
        require(block.timestamp >= end, "open");
        require(raised >= goal && !released, "not releasable");
        released = true;
        _credit(creator, raised);
    }

    function refund() external {
        require(block.timestamp >= end && raised < goal, "not refundable");
        uint256 amount = pledged[msg.sender];
        require(amount > 0, "no pledge");
        pledged[msg.sender] = 0;
        _credit(msg.sender, amount);
    }
}

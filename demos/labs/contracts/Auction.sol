// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Credits} from "./Credits.sol";

/// @notice 仅演示出价与价款结算，不含商品或 NFT 交割。
contract Auction is Credits {
    address public immutable seller = msg.sender;
    uint256 public immutable end;
    address public leader;
    uint256 public highest;
    bool public settled;
    event Bid(address indexed bidder, uint256 value);
    event Settled(address indexed winner, uint256 amount);

    constructor(uint32 duration) {
        require(duration > 0, "invalid duration");
        end = block.timestamp + duration;
    }

    function bid() external payable {
        require(block.timestamp < end, "closed");
        require(msg.sender != seller, "seller");
        require(msg.value > highest, "low bid");
        _credit(leader, highest);
        highest = msg.value;
        leader = msg.sender;
        emit Bid(leader, highest);
    }

    function settle() external {
        require(block.timestamp >= end && !settled, "not ready");
        settled = true;
        _credit(seller, highest);
        emit Settled(leader, highest);
    }
}

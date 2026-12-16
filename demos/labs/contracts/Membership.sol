// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Credits} from "./Credits.sol";

contract Membership is Credits {
    address public immutable merchant = msg.sender;
    uint256 public immutable price;
    uint256 public immutable period;
    mapping(address => uint256) public expires;
    event Renewed(address indexed member, uint256 until);

    constructor(uint256 fee, uint32 secondsPerPeriod) {
        require(fee > 0 && secondsPerPeriod > 0, "invalid terms");
        price = fee;
        period = secondsPerPeriod;
    }

    function renew() external payable {
        require(msg.value == price, "wrong fee");
        uint256 old = expires[msg.sender];
        expires[msg.sender] = (old > block.timestamp ? old : block.timestamp) + period;
        _credit(merchant, price);
        emit Renewed(msg.sender, expires[msg.sender]);
    }

    function active(address member) external view returns (bool) {
        return expires[member] > block.timestamp;
    }
}

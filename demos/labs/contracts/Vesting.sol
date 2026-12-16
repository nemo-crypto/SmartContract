// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Credits} from "./Credits.sol";

contract Vesting is Credits {
    address public immutable beneficiary;
    uint256 public immutable start = block.timestamp;
    uint256 public immutable duration;
    uint256 public immutable grant;
    uint256 public released;

    constructor(address recipient, uint32 secondsToVest) payable {
        require(recipient != address(0) && secondsToVest > 0 && msg.value > 0, "invalid grant");
        beneficiary = recipient;
        duration = secondsToVest;
        grant = msg.value;
    }

    function vested() public view returns (uint256) {
        uint256 elapsed = block.timestamp - start;
        return elapsed >= duration ? grant : grant * elapsed / duration;
    }

    function release() external {
        uint256 amount = vested() - released;
        require(amount > 0, "nothing vested");
        released += amount;
        _credit(beneficiary, amount);
    }
}

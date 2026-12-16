// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @notice 示例共用的待领账本。派生合约负责保证每笔入账都有资金支持。
abstract contract Credits {
    mapping(address => uint256) public credits;
    uint256 public totalCredits;
    event Credited(address indexed account, uint256 amount);
    event Withdrawn(address indexed account, uint256 amount);

    function _credit(address account, uint256 amount) internal {
        if (amount == 0) return;
        credits[account] += amount;
        totalCredits += amount;
        emit Credited(account, amount);
    }

    function withdraw() external {
        uint256 amount = credits[msg.sender];
        require(amount != 0, "no credit");
        credits[msg.sender] = 0;
        totalCredits -= amount;
        (bool ok,) = payable(msg.sender).call{value: amount}("");
        require(ok, "payment failed");
        emit Withdrawn(msg.sender, amount);
    }
}

// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

interface Pool {
    function flashLoan(uint256 amount) external;
    function deposit(uint256 minShares) external payable returns (uint256);
}

// 两条失败路径：仅还本金，或在回调中尝试把还款记为存款。
contract Probe {
    bool private asDeposit;

    function run(Pool pool, uint256 amount, bool depositInstead) external payable {
        asDeposit = depositInstead;
        pool.flashLoan(amount);
    }

    function onFlashLoan(uint256 fee) external payable {
        if (asDeposit) {
            Pool(msg.sender).deposit{value: msg.value + fee}(0);
        } else {
            (bool ok,) = payable(msg.sender).call{value: msg.value}("");
            require(ok);
        }
    }
}

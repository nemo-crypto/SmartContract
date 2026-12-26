// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

interface IFlashBorrower {
    function onFlashLoan(uint256 fee) external payable;
}

/// @notice ETH 资金池教学模型。份额不可转让，贷款只能由借款合约自身发起。
contract FlashVault {
    uint256 public totalAssets;
    uint256 public totalShares;
    mapping(address => uint256) public sharesOf;
    bool private busy;
    address private activeBorrower;

    error Busy();
    error InvalidAmount();
    error BelowMinimum();
    error TransferFailed();
    error InsufficientRepayment();

    event Deposit(address indexed owner, uint256 assets, uint256 shares);
    event Redeem(address indexed owner, uint256 assets, uint256 shares);
    event FlashLoan(address indexed borrower, uint256 amount, uint256 fee);

    modifier guarded() {
        if (busy) revert Busy();
        busy = true;
        _;
        busy = false;
    }

    function deposit(uint256 minShares) external payable guarded returns (uint256 shares) {
        // 资产上限保证两次按比例换算的乘积均能用 uint256 表示。
        if (msg.value == 0 || msg.value > type(uint128).max - totalAssets) revert InvalidAmount();
        shares = totalShares == 0 ? msg.value : msg.value * totalShares / totalAssets;
        if (shares == 0 || shares < minShares) revert BelowMinimum();
        sharesOf[msg.sender] += shares;
        totalShares += shares;
        totalAssets += msg.value;
        emit Deposit(msg.sender, msg.value, shares);
    }

    function redeem(uint256 shares, uint256 minAssets) external guarded returns (uint256 assets) {
        if (shares == 0 || shares > sharesOf[msg.sender]) revert InvalidAmount();
        assets = shares * totalAssets / totalShares;
        if (assets < minAssets) revert BelowMinimum();
        sharesOf[msg.sender] -= shares;
        totalShares -= shares;
        totalAssets -= assets;
        (bool sent,) = payable(msg.sender).call{value: assets}("");
        if (!sent) revert TransferFailed();
        emit Redeem(msg.sender, assets, shares);
    }

    function flashFee(uint256 amount) public pure returns (uint256) {
        if (amount == 0) revert InvalidAmount();
        return (amount - 1) / 1000 + 1; // 0.1%，不足 1 wei 向上取整
    }

    function flashLoan(uint256 amount) external guarded {
        uint256 fee = flashFee(amount);
        if (amount > totalAssets || fee > type(uint128).max - totalAssets) revert InvalidAmount();
        // 比较本次交易前后的余额，避免把历史额外转入的 ETH 当成还款。
        uint256 beforeLoan = address(this).balance;
        activeBorrower = msg.sender;
        IFlashBorrower(msg.sender).onFlashLoan{value: amount}(fee);
        delete activeBorrower;
        if (address(this).balance < beforeLoan + fee) revert InsufficientRepayment();
        totalAssets += fee;
        emit FlashLoan(msg.sender, amount, fee);
    }

    receive() external payable {
        if (msg.sender != activeBorrower) revert InvalidAmount();
    }
}

/// @notice 用户预付费用，回调只演示原子还款，不执行外部交易。
contract DemoBorrower is IFlashBorrower {
    FlashVault public immutable vault;

    constructor(FlashVault pool) {
        vault = pool;
    }

    function borrow(uint256 amount) external payable {
        require(msg.value == vault.flashFee(amount), "incorrect fee");
        vault.flashLoan(amount);
    }

    function onFlashLoan(uint256 fee) external payable {
        require(msg.sender == address(vault), "only vault");
        (bool paid,) = payable(msg.sender).call{value: msg.value + fee}("");
        require(paid, "repayment failed");
    }
}

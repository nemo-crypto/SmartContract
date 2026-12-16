// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @notice 纯计算器。限制输入位宽，使含费分子在 uint256 内可表示。
contract AmmQuote {
    function quote(uint112 reserveIn, uint112 reserveOut, uint112 amountIn, uint16 feeBps)
        external pure returns (uint256 amountOut)
    {
        require(reserveIn > 0 && reserveOut > 0 && amountIn > 0, "empty input");
        require(feeBps < 10000, "invalid fee");
        uint256 net = uint256(amountIn) * (10000 - feeBps);
        amountOut = net * reserveOut / (uint256(reserveIn) * 10000 + net);
        require(amountOut > 0, "dust");
    }
}

// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @notice 固定名单二选一投票，仅计票，不执行提案。
contract Ballot {
    uint256 public immutable end;
    mapping(address => bool) public eligible;
    mapping(address => bool) public voted;
    uint256 public yes;
    uint256 public no;
    event Voted(address indexed voter, bool support);

    constructor(address[] memory voters, uint32 duration) {
        require(duration > 0 && voters.length > 0 && voters.length <= 100, "invalid terms");
        end = block.timestamp + duration;
        for (uint256 i; i < voters.length; ++i) {
            address voter = voters[i];
            require(voter != address(0) && !eligible[voter], "invalid voter");
            eligible[voter] = true;
        }
    }

    function vote(bool support) external {
        require(block.timestamp < end, "closed");
        require(eligible[msg.sender] && !voted[msg.sender], "not eligible");
        voted[msg.sender] = true;
        if (support) ++yes;
        else ++no;
        emit Voted(msg.sender, support);
    }

    function passed() external view returns (bool) {
        require(block.timestamp >= end, "open");
        return yes > no;
    }
}

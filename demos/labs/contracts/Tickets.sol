// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @notice 免费预约，开场前可退位，开场后由主办方核销。
contract Tickets {
    enum State { None, Reserved, Used }
    address public immutable organizer = msg.sender;
    uint256 public immutable opens;
    uint256 public remaining;
    mapping(address => State) public state;
    event Updated(address indexed guest, State state);

    constructor(uint32 capacity, uint32 delay) {
        require(capacity > 0 && delay > 0, "invalid event");
        remaining = capacity;
        opens = block.timestamp + delay;
    }

    function reserve() external {
        require(block.timestamp < opens && remaining > 0, "unavailable");
        require(state[msg.sender] == State.None, "already reserved");
        --remaining;
        state[msg.sender] = State.Reserved;
        emit Updated(msg.sender, State.Reserved);
    }

    function cancel() external {
        require(block.timestamp < opens && state[msg.sender] == State.Reserved, "cannot cancel");
        ++remaining;
        delete state[msg.sender];
        emit Updated(msg.sender, State.None);
    }

    function checkIn(address guest) external {
        require(msg.sender == organizer, "organizer only");
        require(block.timestamp >= opens && state[guest] == State.Reserved, "invalid ticket");
        state[guest] = State.Used;
        emit Updated(guest, State.Used);
    }
}

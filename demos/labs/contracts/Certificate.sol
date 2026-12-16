// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

contract Certificate {
    enum Status { Unknown, Valid, Revoked }
    address public immutable issuer = msg.sender;
    mapping(bytes32 => Status) public status;
    event Changed(bytes32 indexed digest, Status state);

    function issue(bytes32 digest) external {
        require(msg.sender == issuer, "issuer only");
        require(digest != bytes32(0) && status[digest] == Status.Unknown, "invalid digest");
        status[digest] = Status.Valid;
        emit Changed(digest, Status.Valid);
    }

    function revoke(bytes32 digest) external {
        require(msg.sender == issuer, "issuer only");
        require(status[digest] == Status.Valid, "not valid");
        status[digest] = Status.Revoked;
        emit Changed(digest, Status.Revoked);
    }
}

// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IAgentId {
    function balanceOf(address account) external view returns (uint256);
}

/// @notice A task board for field observations. Records file hashes and curator decisions.
contract FieldNotes {
    enum Status { NotStarted, Claimed, Submitted, Accepted, ChangesRequested }

    struct Task {
        string title;
        string instructions;
        bool open;
    }

    struct Entry {
        Status status;
        bytes32 digest;
        uint256 revision;
    }

    IAgentId public immutable agentId;
    address public immutable curator;
    Task[] private tasks;
    mapping(uint256 => mapping(address => Entry)) public entries;

    event TaskPublished(uint256 indexed taskId);
    event TaskClosed(uint256 indexed taskId);
    event Claimed(uint256 indexed taskId, address indexed contributor);
    event EvidenceSubmitted(uint256 indexed taskId, address indexed contributor, bytes32 digest);
    event Reviewed(uint256 indexed taskId, address indexed contributor, bool accepted);

    error InvalidRegistry();
    error CuratorOnly();
    error AgentIdRequired();
    error UnknownTask();
    error TaskNotOpen();
    error InvalidText();
    error InvalidState();
    error EmptyDigest();
    error SubmissionChanged();

    constructor(address registry) {
        if (registry.code.length == 0) revert InvalidRegistry();
        agentId = IAgentId(registry);
        curator = msg.sender;
    }

    modifier onlyCurator() {
        if (msg.sender != curator) revert CuratorOnly();
        _;
    }

    modifier onlyAgent() {
        if (agentId.balanceOf(msg.sender) == 0) revert AgentIdRequired();
        _;
    }

    function taskCount() external view returns (uint256) {
        return tasks.length;
    }

    function getTask(uint256 taskId) external view returns (Task memory) {
        if (taskId >= tasks.length) revert UnknownTask();
        return tasks[taskId];
    }

    function publish(string calldata title, string calldata instructions) external onlyCurator {
        if (bytes(title).length == 0 || bytes(title).length > 96 ||
            bytes(instructions).length == 0 || bytes(instructions).length > 720) revert InvalidText();
        uint256 taskId = tasks.length;
        tasks.push(Task(title, instructions, true));
        emit TaskPublished(taskId);
    }

    /// @notice Stop new claims. Already claimed work can still be submitted and reviewed.
    function close(uint256 taskId) external onlyCurator {
        if (taskId >= tasks.length) revert UnknownTask();
        if (!tasks[taskId].open) revert TaskNotOpen();
        tasks[taskId].open = false;
        emit TaskClosed(taskId);
    }

    function claim(uint256 taskId) external onlyAgent {
        if (taskId >= tasks.length) revert UnknownTask();
        if (!tasks[taskId].open) revert TaskNotOpen();
        Entry storage entry = entries[taskId][msg.sender];
        if (entry.status != Status.NotStarted) revert InvalidState();
        entry.status = Status.Claimed;
        emit Claimed(taskId, msg.sender);
    }

    function submitEvidence(uint256 taskId, bytes32 digest) external onlyAgent {
        if (taskId >= tasks.length) revert UnknownTask();
        if (digest == bytes32(0)) revert EmptyDigest();
        Entry storage entry = entries[taskId][msg.sender];
        if (entry.status != Status.Claimed && entry.status != Status.ChangesRequested) revert InvalidState();
        entry.status = Status.Submitted;
        entry.digest = digest;
        entry.revision += 1;
        emit EvidenceSubmitted(taskId, msg.sender, digest);
    }

    function review(uint256 taskId, address contributor, bool accepted, uint256 expectedRevision) external onlyCurator {
        if (taskId >= tasks.length) revert UnknownTask();
        Entry storage entry = entries[taskId][contributor];
        if (entry.status != Status.Submitted) revert InvalidState();
        if (entry.revision != expectedRevision) revert SubmissionChanged();
        entry.status = accepted ? Status.Accepted : Status.ChangesRequested;
        emit Reviewed(taskId, contributor, accepted);
    }
}

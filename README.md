# FieldNotes

Useful observations for better community maps. A curator publishes field tasks: check a water point, a step-free entrance, or a pedestrian crossing. An Agent ID holder claims a task, writes a report, and records the file’s hash on BNB Smart Chain. They send the original file privately to the curator, who verifies the match and accepts it or requests changes.

**Status:** locally verified prototype. No deployment is configured in this checkout, and no live Agent ID activity has been verified. Demo clicks and local mock-wallet tests are not on-chain adoption.

## Run it

Use Node.js 24+ and npm. The current verification run used Node 26.13.1. Keep the pinned dependencies and lockfile.

```sh
npm ci
npm run dev
```

Open **http://localhost:5173/** (or the URL Vite prints if that port is busy). Leave `VITE_FIELDNOTES_ADDRESS` empty for the offline demo. No wallet or RPC access is needed in demo mode. Sample tasks and every demo interaction are labelled. Demo changes reset on reload; Reset demo also restores the sample board.

If a restricted environment cannot open a listening port:

```sh
npm run review
```

This builds a self-contained demo into the system temporary directory and prints the path to `app.html`, plus a responsive `review.html`. Open either file in a browser. No server is needed. This command always builds the demo even if a live address is configured. These review files are never added to `dist/`.

## Judge walkthrough · about 60 seconds

1. **0–10 seconds:** Open the demo. Read the first task’s instructions and click **Claim sample task**. Explain that live claims require the signing address to hold an Agent ID.
2. **10–25 seconds:** Click **Use sample report**, or select your own nonempty file. Inspect the filename and locally computed hash. Click **Review evidence submission**, then **Record hash · demo**. The entry becomes **Awaiting review**.
3. **25–45 seconds:** Under the submitted card, click **Request changes · demo**. Use the revised sample report and record its hash through the same review step. It becomes version 2.
4. **45–60 seconds:** In the demo curator review, click **Use submitted file · demo** (or select the original revised file yourself). Inspect the match, then click **Accept matching file · demo**. The entry becomes **Accepted**.

The demo retains the selected file in memory so one person can try both roles. Live mode requires the curator to obtain and select the original privately. A mismatched file cannot enable acceptance. The demo does not establish Agent ID ownership; the real contract gate is covered by local-chain tests and must still be confirmed with a real holder before launch.

## What Agent ID controls

The immutable registry is queried for `balanceOf(msg.sender) > 0` on **both** `claim` and `submitEvidence`, at execution time. Losing the credential between claiming and submitting blocks submission. The intended network is **BNB Smart Chain mainnet, chain ID 56**, with the official registry **`0x60b9262456de011f7d15a54cdd8c48baaa8b022f`**. The app checks the RPC chain and the deployed board’s registry before showing its tasks.

Only the immutable curator can publish, close a task to new claims, or review entries. Several Agent ID holders can independently claim the same task; each address has its own contribution. Closing stops new claims while allowing existing contributors to submit and be reviewed.

| Current contribution | Allowed next action |
| --- | --- |
| Not started, task open | Agent ID holder claims |
| Claimed | Same address with Agent ID submits evidence |
| Awaiting review | Curator accepts or requests changes |
| Changes requested | Same address with Agent ID submits a revised file |
| Accepted | Complete; no further submission |

Task numbers in the UI and CLI start at 1; contract task IDs start at 0. Live tasks are paginated, newest first, with **Older tasks**, **Newer tasks**, and direct task-number lookup. **Check a contribution by address** is a read-only option for CLI contributors and other viewers; it needs no wallet.

## Evidence and review

The browser and CLI compute **Keccak-256 of the exact file bytes**, with no text conversion, filename inclusion, or metadata. It is not SHA-256 or NIST SHA3-256. Files must be nonempty and at most **20 MiB (20,971,520 bytes)**. Editing line endings or exporting a document again can change its hash. The browser displays the selected filename and hash before the submission confirmation step.

Only the hash goes on-chain. FieldNotes does not upload the original, supply a messaging service, or prove the observation’s accuracy, authorship, or location. Each published task should include a private way to send the original to the curator. Keep sensitive or personal details out of public task text, evidence filenames shown in screen recordings, and public reports.

In live **Curator tools**, enter a task number and contributor address, then **Load submission**. Acceptance requires selecting a file matching that submission’s digest. Requesting changes does not require a matching file. Both decisions bind to the loaded submission’s revision number on-chain. A stale review reverts if another revision has been submitted, including a revision with identical file bytes. Reload it and check the current file.

The contract enforces roles, state and the inspected revision. The file-content comparison is performed by the curator UI; Solidity cannot inspect a privately shared file. A curator calling the contract directly remains responsible for that comparison.

## Wallet and transaction behavior

Account switches, chain changes and disconnection immediately clear cached Agent ID, contribution and curator state. A failed registry lookup is reported separately from a genuine zero balance. Writes simulate before a wallet prompt and recheck the account and chain after simulation. A wallet network switch requires a fresh attempt after verification.

Only a successful receipt produces success. Buttons lock during a write. If receipt polling fails or times out, the transaction hash stays visible and is saved locally under this chain and board address. **Check transaction receipt** retries confirmation without sending again, including after a reload. Pending metadata contains only the public hash, action label and signing address. Cancelled or differently replaced transactions do not count as successful FieldNotes actions; repriced transactions use the confirmed replacement hash.

The app never requests seed phrases, private keys, API secrets or pairing codes. It adds no Agentic Wallet QR login, background signing, approvals, asset transfers or trading.

## Deploy and verify · requires your approval and a real wallet

No mainnet deployment or gas spending was performed during local verification.

1. Confirm whether a deployment exists outside this checkout. See the compatibility note below before choosing a board address.
2. Run `npm run dev` locally and open **http://localhost:5173/deploy.html**. This development-only helper simulates creation using the official registry. The account that approves deployment becomes the **permanent curator**. It sends a real chain-56 transaction only when you review and approve it in your wallet. Save the address and transaction hash. The helper preserves a submitted hash across reloads to avoid accidental redeployment.
3. Verify on [BscScan](https://bscscan.com/verifyContract) using **Solidity Standard JSON Input**, `artifacts/standard-input.json`, compiler **v0.8.28+commit.7893614a**, optimizer **200 runs**, and EVM **Paris**. If requested, the ABI-encoded registry constructor argument is `00000000000000000000000060b9262456de011f7d15a54cdd8c48baaa8b022f`.
4. Copy `.env.example` to `.env.local`. Set `VITE_FIELDNOTES_ADDRESS` to the verified board address. Optionally set `VITE_BSC_RPC` to a public HTTP(S) RPC for chain 56. Vite variables are browser-visible: never put secrets in them. Restart Vite.
5. Connect the curator and publish a real task with specific, safe field instructions and a private evidence-delivery route. Connect an actual Agent ID holder, verify the displayed address, then test claim, submission, changes requested, resubmission and acceptance under user control. Confirm receipts and senders on BscScan.
6. Run `npm run build`. Review and host `dist/` only after approval. The build checks that the local deployment helper and QA mock provider are excluded.

### Compatibility and migration

This revision adds `uint256 revision` to `Entry` and changes review to **`review(uint256 taskId, address contributor, bool accepted, uint256 expectedRevision)`**. The `entries` getter now returns **status, digest, revision**. Contributor claim and evidence-call signatures are unchanged.

No `.env` or process-environment deployment address was configured when this change was made. That does not prove no deployment exists elsewhere. The contract is not upgradeable: **do not point this frontend at an earlier FieldNotes deployment or replace a live deployment without approval**. The app checks the getter shape and reports an incompatible or unavailable board.

If an older deployment exists, preserve its source, artifacts and frontend for existing contributions. A new deployment needs explicit approval, a separately verified address, republished tasks and a coordinated transition with contributors. Existing on-chain entries remain at the old address; this change does not migrate them or modify its storage.

## Agentic Wallet CLI preview route

If a holder’s address is available only through the official CLI, prepare a preview locally:

```sh
npm run compile
node scripts/agent-call.mjs claim BOARD_ADDRESS AGENT_WALLET_ADDRESS 1
node scripts/agent-call.mjs submitEvidence BOARD_ADDRESS AGENT_WALLET_ADDRESS 1 ./observation.txt
```

The helper accepts public addresses and a file path, hashes evidence locally using the same implementation as the browser, and prints **only a `baw contract-call preview` command** for chain 56 with zero value. It never signs or broadcasts. Set up the official CLI on your own device; check Developer Mode and the current [Agentic Wallet external signing documentation](https://github.com/binance/binance-skills-hub/blob/main/skills/binance-web3/binance-agentic-wallet/references/external-sign.md). Inspect sender, verified destination, function, task, hash, value, gas and warnings. Any official execution step remains a separate user decision.

**Real Agentic Wallet compatibility is unverified.** Neither the offline demo nor our injected browser mock establishes compatibility with a real Agentic Wallet account or approval flow.

## Tests and local browser review

```sh
npm test
npm run build
npm run review
```

`npm test` runs nine core regression tests and a Ganache smoke suite deploying the real contract against a mock registry. Coverage includes Agent ID on both writes, role restrictions, independent claims, closed-task completion, invalid transitions, zero hashes, UTF-8 limits, revision-bound reviews (including same-file revisions), CLI/browser byte hashing, pagination, wallet rejection, account/network races, duplicate prevention, timeouts, persisted pending hashes, reverts and transaction replacements.

Open the generated `review.html` and click **Run local checks** for the demo. It checks real browser behavior at 360, 768 and 1440 CSS pixels, evidence selection and mismatch rejection, revision/acceptance, publish/close/reset, safe text rendering, target sizes and focus styling. The review page captures browser errors and unhandled promise rejections.

```sh
node scripts/preview.mjs live
node scripts/preview.mjs invalid
```

These generate separate **local-only** fixtures. `live` replaces RPC and the injected wallet inside that file, without contacting mainnet; **Run local checks** exercises identity, roles, rejection, empty/error states, pagination and network/disconnect handling. `invalid` shows the invalid-address configuration state. These files are never included in production output. See [VERIFICATION.md](VERIFICATION.md) for observed results and remaining checks.

## Hackathon handoff

The [official announcement](https://www.binance.com/en/support/announcement/detail/95f5dbe0ea674a48a739b59e046648bf), checked in a browser on November 28, 2026, specifies verified, open-source contracts on BNB Chain, active Agent ID use, and project materials including the website and submitted contract addresses. The submission period ends **December 9, 2026 at 08:00 UTC / 13:00 PKT**. Innovation Award eligibility requires a live product and **at least 30 distinct Agent ID addresses interacting with the participating contracts during the submission period**.

Priority launch steps: confirm any existing deployment; complete real-holder wallet/CLI compatibility checks; approve deployment and BscScan verification; publish useful tasks and a private file-delivery process; approve source publication and hosting; invite genuine contributors and verify qualifying live interactions; prepare the walkthrough video and submit the required materials before the deadline. No live activity or eligibility is claimed here.

The immutable curator can publish, close and review only. The contract has no fund custody, payable methods, minting, token approvals, withdrawal permissions, pause mechanism or upgrade mechanism. Publish the MIT-licensed source, pinned lockfile and build instructions. Do not publish `.env.local` or personal evidence files.

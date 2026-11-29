# FieldNotes local verification · November 28, 2026

Work completed in the supplied directory. There is no Git metadata in this checkout, so no Git diff, branch or commit was available. No AGENTS.md was present in the project or its ancestors. Initial source behavior was reviewed before edits; the original npm install, smoke test and production build passed. Original key files were copied to `/tmp/fieldnotes-original` before changes. No configured `.env` deployment or process-environment board address was found.

## Confirmed defects and fixes

| Confirmed behavior | Fix / regression evidence |
| --- | --- |
| Only the newest 50 tasks could be fetched, hiding older contributions | Twelve-task pagination, older/newer controls, direct task-number lookup and public contribution lookup. Browser reaches task 1 on a 101-task fixture; core pagination test enumerates every ID once. |
| Account changes left old eligibility and curator flags alive while reads were in flight; chain changes/disconnect were unhandled | Clear identity, board and loaded reviews synchronously on every identity event; ignore stale refresh results. Local mock browser tests verify curator → guest, chain change and disconnect. |
| Registry RPC failure prevented reading the board and could not be presented separately from no Agent ID | Balance reads have their own failure state. Tasks remain readable; contributor writes stay unavailable until ownership is verified. Browser distinguishes failed lookup and actual zero balance. |
| Transaction polling discarded the visible transaction hash and had no receipt-only recovery path | Pending hash/action/signer persist per chain and contract. Writes stay locked until the receipt is checked; core tests cover timeout, reload and duplicate prevention. |
| A transaction could keep using the old signer after asynchronous simulation/network work | Recheck active provider account, session generation and chain before sending. Tests switch each during simulation and assert no write. |
| A stale curator review could affect a later submission | On-chain submission revision and `expectedRevision` in review. Local-chain regression rejects stale reviews, including resubmissions with identical bytes. This changes the ABI and requires a separately approved deployment if an older board exists. |
| Demo acceptance skipped original-file verification | Shared review controls require a matching file; the demo includes a clearly labelled in-memory original-file convenience action. Browser tests reject missing/wrong files, then verify and accept revision 2. |
| Successful wallet retries could leave an earlier cancellation message visible | Clear action feedback when a new action starts. Browser regression verifies the stale error disappears. |
| Character-only publishing limits allowed text that exceeded Solidity UTF-8 byte limits | Trim and validate byte length before calling the wallet. Core and local-chain tests cover multibyte titles. |
| Receipt replacement could be treated as success for the intended action | Reject cancelled/differently replaced actions and preserve the confirmed hash for repriced transactions. Core tests exercise replacement callbacks. |
| Deployment pending hash was memory-only | Helper persists the public deployment hash, simulates creation, and rechecks signer/network. It was bundled independently; no deployment was sent. |

Existing contract checks that were already correct: Agent ID is checked on `msg.sender` for both contributor writes; only the curator can manage/review; independent claims are isolated; closing allows already-claimed work to finish; accepted evidence cannot be resubmitted. On-chain and user-provided text is rendered with textContent, never injected as HTML. Browser injection fixture confirms text stays inert.

## Passed

- `npm ci`: succeeded with the pinned lockfile. Optional native install-script warnings were left alone.
- `npm test`: **9 core tests** plus the real-contract Ganache smoke suite. Hashing matches between browser File bytes and CLI bytes. Empty/oversized files are rejected in both paths, with CLI size validation before reading file contents.
- `npm run build`: regenerated Solidity artifacts, standard compiler input and the production Vite output. Automated output checks exclude the deployment helper and local QA provider.
- Independent Vite build of `deploy.html` with `write: false`: succeeded without changing public output or invoking a wallet.
- Real Brave browser using the self-contained review build: **28 demo assertions** and **21 mock-wallet assertions** passed. The generated test provider intercepts RPC locally; none of these interactions reached mainnet or signed real transactions.
- Demo: claim → local file hash → distinct submission review → awaiting review → request changes → resubmit revision 2 → mismatched-file rejection → matching-file acceptance. Publish, close, reset and text safety also passed.
- Mock live UI: empty board, wallet rejection, successful retry, verified holder, curator visibility, missing provider with CLI guidance, zero balance, registry error, synchronous role invalidation, network changes, disconnect, 101-task pagination and RPC failure/recovery.
- Layout: actual **360, 768 and 1440 CSS pixel iframe viewports**, no horizontal app scrolling, visible controls at least 44px high. Live address/status text fits those widths too. Mobile/tablet and wide desktop screenshots were inspected.
- Native keyboard check: Tab reveals the skip link and visible focus ring; Enter skips to tasks; Tab reaches Claim; Enter claims, returns focus to the task heading, then Tab reaches the labelled evidence picker.
- Invalid-address configuration page was inspected in the browser. It explains the configuration problem, disables wallet actions and gives a recovery path.
- Browser review instrumentation captured no JavaScript errors or unhandled promise rejections during the passing suites. Accessibility-tree inspection showed labelled controls, headings and status content.
- Official Binance announcement opened successfully in Brave after both web-tool connections failed. The registry address, ERC-721 balance gate, submission period, verified/open-source contract requirements, safety rules and 30-address Innovation Award threshold matched the implementation/docs.

Vite could not bind `127.0.0.1:5173` or `::1:5173` in this sandbox (`listen EPERM`). A normal local server/browser preview was therefore not verified here. Recovery was `npm run review`: a real browser loaded the bundled app from a local file and ran the checks there. The standard `npm run dev` route remains available to the user in a terminal that can listen on localhost.

Ganache reported a Node 26 native µWS incompatibility and successfully used its JavaScript fallback. Vite reported that an unused upstream `node:worker_threads` import was externalized. Both builds and the browser hashing workflow succeeded; these warnings did not prevent local verification.

## Unverified / remaining launch work

These are limitations or possible integration risks, not claims of confirmed production defects:

1. **Real Agentic Wallet compatibility:** browser injection, CLI preview output accepted by the currently installed official CLI, actual user approval, and a claim/submission signed by the address that holds an Agent ID. Local mocks do not establish compatibility.
2. **Mainnet deployment, public RPC reliability, chain-56 receipts and BscScan verification:** no gas was spent and no deployment was created/replaced. Source compatibility with an existing deployment elsewhere must be confirmed before launch. README explains the changed ABI and migration boundary.
3. **Live activity:** no qualifying real interactions are verified. Confirm at least 30 distinct Agent ID holder addresses interacting with submitted contracts during the announced period before claiming Innovation Award eligibility.
4. **Full assistive-technology check:** run VoiceOver/NVDA through claim, file selection and status announcements. Semantic labels/status regions and keyboard behavior were checked, but a full screen-reader session was not run.
5. **Actual reduced-motion preference:** the CSS guard was statically checked. No OS preference or DevTools media emulation was changed. In Chrome DevTools → More tools → Rendering → Emulate CSS media feature prefers-reduced-motion: reduce, confirm transitions disappear. The review page’s override button is an inspection aid, not proof that the media query ran.
6. **Performance/device profiling:** Chrome DevTools → Performance, record the evidence hashing and review flow; inspect frame timing (16.7ms target at 60Hz). Test on a physical low-end phone and at 200% text scaling. No profiler measurement or physical-device claim is made here.

## Design audit

Source scan used a temporary copy of the root HTML/CSS/JS because the audit utility otherwise chose only `lib/`. **24 applicable static checks were clean; 4 framework-specific checks were not applicable**, not reported as passes. Manual review covered JS-generated copy, semantic controls, safe rendering, source palette, functional states and screenshots. No loaded-module departure remains requiring a code fix. The requested paper ground, contour detail, task identifiers, sample labels and hash-only monospace use are recorded in `design/MASTER.md`. The lookup’s purple palette, member metrics, font downloads and scroll animation suggestions were discarded because they conflicted with the supplied brief; contrast/accessibility guidance was retained. No animation dependency was added.

Measured contrast: ink/paper **11.00:1**, muted text/white **5.90:1**, white/green button **9.32:1**, ochre/accent background **4.94:1**, error/error background **6.56:1**, muted text/lime **4.90:1**. Only a 120ms opacity hover transition is used; the reduced-motion rule removes it. System typography keeps the interface offline; there is no webfont-loading dependency.

Visual direction: civic field notebook, requested off-white/forest green palette, restrained warm accent, flat bordered task surfaces, task-first mobile layout. Interaction direction: explicit claim, file selection, transaction review and confirmed result, with direct status changes. Set aside: oversized landing page; empty minimal board; dashboard statistics; decorative map widgets. Kept: a field notebook with useful instructions. Full responsive motion profiling and OS-reduced-motion validation remain handed over as specified above.

Modules loaded: motion-principles, css-native, mobile-principles, ui-ux-pro-max, tells, design-audit.
Modules not loaded: none.

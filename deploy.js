import { createPublicClient, createWalletClient, custom, encodeDeployData, http } from 'viem'
import { bsc } from 'viem/chains'
import artifact from './artifacts/FieldNotes.json'
import { describeError, REGISTRY } from './lib/core.js'

const button = document.querySelector('#deploy')
const result = document.querySelector('#result')
const key = 'fieldnotes:56:deployment'
let submittedHash
try {
  const saved = localStorage.getItem(key)
  if (/^0x[\da-f]{64}$/i.test(saved)) submittedHash = saved
} catch { /* browser storage may be disabled */ }
if (submittedHash) { button.textContent = 'Check deployment receipt'; result.textContent = `Deployment pending: ${submittedHash}` }
let busy = false
button.addEventListener('click', async () => {
  if (busy) return
  busy = true; button.disabled = true
  try {
    const rpc = createPublicClient({ chain: bsc, transport: http(import.meta.env.VITE_BSC_RPC || 'https://bsc-dataseed.bnbchain.org') })
    if (!submittedHash) {
      if (!window.ethereum) throw new Error('No browser wallet was found. Open this helper in a wallet-enabled browser.')
      const registryCode = await rpc.getCode({ address: REGISTRY })
      if (await rpc.getChainId() !== bsc.id || !registryCode || registryCode === '0x') throw new Error('Could not verify the Agent ID registry on BNB Smart Chain. Check your RPC endpoint.')
      const wallet = createWalletClient({ chain: bsc, transport: custom(window.ethereum) })
      const [account] = await wallet.requestAddresses()
      if (!account) throw new Error('Select a signing account in your wallet.')
      if (await wallet.getChainId() !== bsc.id) {
        await wallet.switchChain({ id: bsc.id })
        throw new Error('Switched to BNB Smart Chain. Check the signing account, then review the deployment again.')
      }
      const deployment = { abi: artifact.abi, bytecode: `0x${artifact.evm.bytecode.object}`, args: [REGISTRY] }
      result.textContent = `Simulating deployment. Permanent curator: ${account}`
      await rpc.call({ account, data: encodeDeployData(deployment) })
      const [active] = await wallet.getAddresses()
      if (active?.toLowerCase() !== account.toLowerCase() || await wallet.getChainId() !== 56) throw new Error('Account or network changed. Check your wallet and review the deployment again.')
      result.textContent = `Review deployment in your wallet. Permanent curator: ${account}`
      submittedHash = await wallet.deployContract({ account, ...deployment })
      try { localStorage.setItem(key, submittedHash) } catch { /* retain hash in memory */ }
    }
    result.textContent = `Deployment sent: ${submittedHash}. Waiting for confirmation…`
    const receipt = await rpc.waitForTransactionReceipt({ hash: submittedHash, timeout: 90_000 })
    if (receipt.status !== 'success' || !receipt.contractAddress) {
      submittedHash = undefined
      try { localStorage.removeItem(key) } catch { /* no-op */ }
      throw new Error('Deployment reverted. No contract was created.')
    }
    result.textContent = `FieldNotes contract: ${receipt.contractAddress}. Deployment: ${submittedHash}`
    // Keep the deployment hash so reload never defaults to another deployment.
    button.textContent = 'Deployment confirmed'
  } catch (error) {
    result.textContent = submittedHash ? `Check deployment ${submittedHash}. ${describeError(error)}` : describeError(error)
    button.textContent = submittedHash ? 'Check deployment receipt' : 'Review deployment in wallet'
    button.disabled = false
  } finally { busy = false }
})

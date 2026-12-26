import { compile } from './compile.mjs';
import { workflowTests } from './workflow.mjs';
const contract = compile(
  new URL('../solidity/contracts/DeliveryEscrow.sol', import.meta.url),
).DeliveryEscrow;
workflowTests('Solidity', { abi: contract.abi, bytecode: '0x' + contract.evm.bytecode.object });

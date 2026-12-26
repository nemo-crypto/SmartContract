import { readFileSync } from 'node:fs';
import solc from 'solc';
export function compile(url) {
  const file = url.pathname.split('/').pop();
  const source = readFileSync(url, 'utf8');
  const output = JSON.parse(
    solc.compile(
      JSON.stringify({
        language: 'Solidity',
        sources: { [file]: { content: source } },
        settings: {
          evmVersion: 'shanghai',
          outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
        },
      }),
    ),
  );
  const errors = (output.errors ?? []).filter((x) => x.severity === 'error');
  if (errors.length) throw new Error(errors.map((x) => x.formattedMessage).join('\n'));
  return output.contracts[file];
}

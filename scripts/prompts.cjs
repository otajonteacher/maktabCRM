const readline = require('node:readline');
const {Writable} = require('node:stream');
module.exports = function prompts() {
  let hidden = false;
  const output = new Writable({write(chunk, _encoding, done) {if (!hidden) process.stdout.write(chunk); done();}});
  output.isTTY = true;
  const rl = readline.createInterface({input: process.stdin, output, terminal: true});
  return {
    ask: (label, secret = false) => new Promise(resolve => {
      hidden = secret;
      if (secret) process.stdout.write(label);
      rl.question(secret ? '' : label, value => {hidden = false; if (secret) process.stdout.write('\n'); resolve(value);});
    }), close: () => rl.close(),
  };
};

// The client's formatting rules.
module.exports = JSON.parse(
  require('node:fs').readFileSync(require.resolve('../src/client/.prettierrc'), 'utf8'),
);

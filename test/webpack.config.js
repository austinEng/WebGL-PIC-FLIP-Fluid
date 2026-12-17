const config = require('../webpack.config')

module.exports = Object.assign({}, config, {
  entry: {test: './test/solver.js'}
})

const { merge } = require('webpack-merge');
const common = require('./webpack.common.js');

module.exports = merge(common, {
  mode: 'development',
  // Keep debugging data out of the JS bundles that Workbox precaches.
  devtool: 'source-map',
  devServer: {
    static: './dist',
  },
});

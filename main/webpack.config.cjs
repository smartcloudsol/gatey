const defaultConfig = require("@wordpress/scripts/config/webpack.config");

module.exports = function () {
  const config = {
    ...defaultConfig,
    resolve: {
      ...defaultConfig.resolve,
      alias: {
        ...defaultConfig.resolve.alias,
        "@smart-cloud/gatey-core$": require.resolve("../core/dist/index.js"),
      },
      fallback: {
        crypto: false,
        buffer: false,
        stream: false,
      }
    },
    externals: {
      ...defaultConfig.externals,
      "aws-amplify": "WpSuiteAmplify",
      "aws-amplify/auth": "WpSuiteAmplify",
      "aws-amplify/auth/cognito": "WpSuiteAmplify",
      "aws-amplify/api": "WpSuiteAmplify",
      "aws-amplify/utils": "WpSuiteAmplify",
      "@smart-cloud/aws-amplify-ui": "WpSuiteAmplify",
      "@smart-cloud/aws-amplify-ui-react": "WpSuiteAmplify",
      "@smart-cloud/aws-amplify-ui-react-core": "WpSuiteAmplify",
      "country-data-list": "WpSuiteAmplify",
      "crypto": "WpSuiteCrypto",
      "jose": "WpSuiteJose",
    },
    optimization: {
      ...defaultConfig.optimization,
      splitChunks: false,
      runtimeChunk: false,
    },
    output: {
      ...defaultConfig.output,
      chunkFilename: "[name].js",
    },
    plugins: [
      ...(defaultConfig.plugins
        ? defaultConfig.plugins.filter(
          (plugin) => plugin?.constructor.name !== "RtlCssPlugin"
        )
        : []),
    ],
  };

  return config;
}

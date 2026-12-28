module.exports = function (api) {
  api.cache(true);
  return {
    presets: ["babel-preset-expo"],
    // PowerSync's async iterators (its README, "Babel plugins: watched queries").
    plugins: ["@babel/plugin-transform-async-generator-functions"],
  };
};

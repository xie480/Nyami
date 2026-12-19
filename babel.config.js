module.exports = {
 presets: ['module:@react-native/babel-preset'],
 plugins: [
   ['@babel/plugin-proposal-decorators', { legacy: true }],
   [
     'module-resolver',
     {
       // 仅解析显式别名，避免把依赖内部的 .. 错误定位到桌面端入口。
       extensions: ['.ios.js', '.android.js', '.js', '.ts', '.tsx', '.json'],
       alias: {
         '@': './src',
       },
     },
   ],
   'react-native-reanimated/plugin',
 ],
};

const fs=require('fs');
const code=fs.readFileSync('twcfg.inline.js','utf8');
const tailwind={};new Function('tailwind',code)(tailwind);
const cfg=tailwind.config;
cfg.content=['/home/user/City-Problem-Reporter/src/**/*.{ejs,js,ts}'];
fs.writeFileSync('tailwind.config.js','module.exports='+JSON.stringify(cfg,null,1));
// Include the component layer that head.ejs defines in <style type="text/tailwindcss">.
const head=fs.readFileSync('/home/user/City-Problem-Reporter/src/views/partials/head.ejs','utf8');
const layer=(head.match(/<style type="text\/tailwindcss">([\s\S]*?)<\/style>/)||[,''])[1];
fs.writeFileSync('tw-in.css','@tailwind base;\n@tailwind components;\n@tailwind utilities;\n'+layer);

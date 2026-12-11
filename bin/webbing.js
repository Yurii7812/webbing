#!/usr/bin/env node
// `npx github:Yurii7812/webbing` で起動する
const { spawn } = require('child_process');
const path = require('path');
const electron = require('electron');
const child = spawn(electron, [path.join(__dirname, '..'), ...process.argv.slice(2)], { stdio: 'inherit' });
child.on('exit', code => process.exit(code ?? 0));

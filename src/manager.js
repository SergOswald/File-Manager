import readline from 'readline';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

// Аналог __dirname и __filename для ES-модулей
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Читаем аргументы командной строки
const args = process.argv.slice(2); // пропускаем node и script path

// Ищем аргумент вида --username=...
const usernameArg = args.find(arg => arg.startsWith('--username='));
const username = usernameArg ? usernameArg.split('=')[1] : 'A kind person';

console.log(`Welcome to the File Manager, ${username}!`);

// Начальное состояние ----
let currentDir = os.homedir();

console.log(`You are currently in ${currentDir}`);

// Настраиваем интерфейс readline ----
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: `${currentDir}> `
});

rl.prompt();

rl.on('line', async (line) => {
  const [command, ...params] = line.trim().split(' ');

  switch (command) {
    case 'ls':
      fs.readdir(currentDir, (err, files) => {
        if (err) return console.error('Error:', err.message);
        files.forEach(f => console.log(f));
        rl.prompt();
      });
      break;

    case 'cd':
      if (params.length === 0) console.log('Specify the path');
      else {
        const newPath = path.resolve(currentDir, params[0]);
        if (fs.existsSync(newPath) && fs.lstatSync(newPath).isDirectory()) {
          currentDir = newPath;
          rl.setPrompt(`${currentDir}> `);
          console.log(`You are currently in ${currentDir}`);
        } else {
          console.log('Directory not found');
          console.log('Operation failed');
        };
      }
      rl.prompt();
      break;

    case 'exit':
      rl.close();
      break;

    default:
      console.log(`Invalid input ${command}`);
      rl.prompt();
  }
});

// ctr + C or exit

rl.on('close', () => {
  console.log(`Thank you for using File Manager, ${username}, goodbye!`);
  process.exit(0);
});

// npm run start -- --username=Serg

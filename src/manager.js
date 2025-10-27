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
const username = usernameArg ? usernameArg.split('=')[1] : 'Гость';

console.log(`Добро пожаловать в файловый менеджер, ${username}!`);

// Начальное состояние ----
let currentDir = os.homedir();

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
        if (err) return console.error('Ошибка:', err.message);
        files.forEach(f => console.log(f));
        rl.prompt();
      });
      break;

    case 'cd':
      if (params.length === 0) console.log('Укажите путь');
      else {
        const newPath = path.resolve(currentDir, params[0]);
        if (fs.existsSync(newPath) && fs.lstatSync(newPath).isDirectory()) {
          currentDir = newPath;
          rl.setPrompt(`${currentDir}> `);
        } else console.log('Директория не найдена');
      }
      rl.prompt();
      break;

    case 'exit':
      rl.close();
      break;

    default:
      console.log(`Неизвестная команда: ${command}`);
      rl.prompt();
  }
});

rl.on('close', () => {
  console.log(`До свидания, ${username}!`);
  process.exit(0);
});

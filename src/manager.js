import readline from 'readline';
import os from 'os';
import path from 'path';
//import fs from 'fs';
import { fileURLToPath } from 'url';
import fs from 'fs';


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
        if (params.length === 0) {
          console.log('Specify the path');
        } else {
          const newPath = path.resolve(currentDir, params[0]);
      
          // Определяем корень текущего диска (Windows) или корневую "/" (Linux/macOS)
          const rootDir = path.parse(currentDir).root;
      
          // Проверяем, что новый путь находится в пределах текущего root
          if (!newPath.startsWith(rootDir)) {
            console.log('Operation failed: cannot go upper than root directory');
          } else if (fs.existsSync(newPath) && fs.lstatSync(newPath).isDirectory()) {
            currentDir = newPath;
            rl.setPrompt(`${currentDir}> `);
            console.log(`You are currently in ${currentDir}`);
          } else {
            console.log('Directory not found');
            console.log('Operation failed');
          }
        }
        rl.prompt();
        break;

      case 'up': {
        const parentDir = path.dirname(currentDir);
        const rootDir = path.parse(currentDir).root;

  // Проверяем, чтобы не выйти за пределы корня
        if (currentDir === rootDir) {
        console.log('Already at root directory');
        } else {
        currentDir = parentDir;
        rl.setPrompt(`${currentDir}> `);
        console.log(`You are currently in ${currentDir}`);
        }

        rl.prompt();
        break;
      }

      case 'cat': {
        if (params.length === 0) {
          console.log('Specify file name');
          rl.prompt();
          break;
        }

        const filePath = path.resolve(currentDir, params[0]);

        // Проверяем, существует ли файл
        if (!fs.existsSync(filePath) || fs.lstatSync(filePath).isDirectory()) {
          console.log('File not found');
          console.log('Operation failed');
          rl.prompt();
          break;
        }

        // Создаём поток чтения
        const readStream = fs.createReadStream(filePath, 'utf-8');

        readStream.on('data', chunk => process.stdout.write(chunk));
        readStream.on('end', () => {
          console.log('\n--- End of file ---');
          rl.prompt();
        });
        readStream.on('error', err => {
          console.error('Error reading file:', err.message);
          rl.prompt();
        });

        break;
      }

      case 'add': {
        if (params.length === 0) {
          console.log('Specify file name');
          rl.prompt();
          break;
        }
      
        const filePath = path.resolve(currentDir, params[0]);
      
        try {
          // Проверяем, существует ли уже файл
          if (fs.existsSync(filePath)) {
            console.log('File already exists');
            console.log('Operation failed');
          } else {
            // Создаём пустой файл
            await fs.promises.writeFile(filePath, '');
            console.log(`File ${params[0]} created successfully`);
          }
        } catch (err) {
          console.error('Error creating file:', err.message);
          console.log('Operation failed');
        }
      
        rl.prompt();
        break;
      }

      case 'mkdir':
        if (!params[0]) {
          console.log('Please provide a directory name.');
          rl.prompt();
          break;
        }

        const dirName = params[0];
        const dirPath = path.resolve(currentDir, dirName);

        try {
          await fs.promises.mkdir(dirPath, { recursive: false });
          console.log(`Directory "${dirName}" created successfully.`);
        } catch (err) {
          if (err.code === 'EEXIST') {
            console.log(`Directory "${dirName}" already exists.`);
          } else {
            console.log('Failed to create directory:', err.message);
          }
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

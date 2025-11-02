// Импорт встроенных модулей Node.js
import readline from 'readline';
import os from 'os';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { createBrotliCompress, createBrotliDecompress } from 'zlib';

// --- Настройка окружения ES-модуля ---
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// --- Чтение имени пользователя из аргумента командной строки ---
const args = process.argv.slice(2);
const usernameArg = args.find(arg => arg.startsWith('--username='));
const username = usernameArg ? usernameArg.split('=')[1] : 'A kind person';

console.log(`Welcome to the File Manager, ${username}!`);

// --- Текущее рабочее положение пользователя ---
let currentDir = os.homedir();
console.log(`You are currently in ${currentDir}`);

// --- Настройка интерфейса командной строки ---
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: `${currentDir}> `
});

// Обновление приглашения при смене директории
const updatePrompt = () => rl.setPrompt(`${currentDir}> `);

// =====================================================
// ===============   ТАБЛИЦА КОМАНД   ==================
// =====================================================

const commands = {
  // ----------- Команда ls: вывод содержимого директории -----------
  async ls() {
    try {
      const items = await fs.promises.readdir(currentDir);
      const detailedItems = await Promise.all(
        items.map(async (name) => {
          const fullPath = path.join(currentDir, name);
          try {
            const stat = await fs.promises.stat(fullPath); // получаем тип (файл/папка)
            const isDir = stat.isDirectory();
            return { name, isDir };
          } catch {
            return { name, isDir: false };
          }
        })
      );

      // Сортировка: сначала каталоги, потом файлы
      const sorted = detailedItems.sort((a, b) => {
        if (a.isDir && !b.isDir) return -1;
        if (!a.isDir && b.isDir) return 1;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      });

      // Вывод результатов
      for (const item of sorted) {
        const type = item.isDir ? '[DIR] ' : '[FILE]';
        console.log(`${type} ${item.name}`);
      }
    } catch (err) {
      console.error('Error:', err.message);
    }
  },

  // ----------- Команда cd: переход в другую директорию -----------
  async cd(...params) {
    if (!params[0]) return console.log('Specify the path');

    const newPath = path.resolve(currentDir, params[0]);
    const rootDir = path.parse(currentDir).root;

    // Защита от выхода за пределы корня
    if (!newPath.startsWith(rootDir)) {
      console.log('Operation failed: cannot go upper than root directory');
      return;
    }

    // Проверяем существование директории
    if (fs.existsSync(newPath) && fs.lstatSync(newPath).isDirectory()) {
      currentDir = newPath;
      updatePrompt();
      console.log(`You are currently in ${currentDir}`);
    } else {
      console.log('Directory not found');
    }
  },

  // ----------- Команда up: подняться на уровень выше -----------
  async up() {
    const parentDir = path.dirname(currentDir);
    const rootDir = path.parse(currentDir).root;

    if (currentDir === rootDir) console.log('Already at root directory');
    else {
      currentDir = parentDir;
      updatePrompt();
      console.log(`You are currently in ${currentDir}`);
    }
  },

  // ----------- Команда cat: вывод содержимого файла -----------
  async cat(...params) {
    if (!params[0]) return console.log('Specify file name');

    const filePath = path.resolve(currentDir, params[0]);
    if (!fs.existsSync(filePath)) return console.log('File not found');

    const readStream = fs.createReadStream(filePath, 'utf-8');
    readStream.on('data', chunk => process.stdout.write(chunk));
    readStream.on('end', () => console.log('\n--- End of file ---'));
    readStream.on('error', err => console.error('Error reading file:', err.message));
  },

  // ----------- Команда add: создание нового файла -----------
  async add(...params) {
    if (!params[0]) return console.log('Specify file name');

    const filePath = path.resolve(currentDir, params[0]);
    if (fs.existsSync(filePath)) return console.log('File already exists');

    try {
      await fs.promises.writeFile(filePath, '');
      console.log(`File "${params[0]}" created successfully`);
    } catch (err) {
      console.error('Error creating file:', err.message);
    }
  },

  // ----------- Команда mkdir: создание новой папки -----------
  async mkdir(...params) {
    if (!params[0]) return console.log('Specify directory name');

    const dirPath = path.resolve(currentDir, params[0]);
    try {
      await fs.promises.mkdir(dirPath);
      console.log(`Directory "${params[0]}" created successfully.`);
    } catch (err) {
      if (err.code === 'EEXIST') console.log('Directory already exists.');
      else console.error('Failed to create directory:', err.message);
    }
  },

  // ----------- Команда rn: переименование файла/папки -----------
  async rn(oldName, newName) {
    if (!oldName || !newName) return console.log('Usage: rn <old> <new>');

    const oldPath = path.resolve(currentDir, oldName);
    const newPath = path.resolve(currentDir, newName);

    try {
      await fs.promises.rename(oldPath, newPath);
      console.log(`Renamed "${oldName}" → "${newName}"`);
    } catch (err) {
      console.error('Rename failed:', err.message);
    }
  },

  // ----------- Команда cp: копирование файла в другую директорию-----------
   async cp(source, destinationDir) {
    // Проверяем, указаны ли оба аргумента
    if (!source || !destinationDir)
      return console.log('Usage: cp <source> <dest_dir>');

    // Определяем абсолютные пути
    const src = path.resolve(currentDir, source);
    const destDir = path.resolve(currentDir, destinationDir);
    const destFile = path.join(destDir, path.basename(source));

    try {
      // Проверяем, существует ли исходный файл
      if (!fs.existsSync(src)) {
        console.log('Source file does not exist.');
        return;
      }

      // Проверяем, существует ли папка назначения
      if (!fs.existsSync(destDir) || !fs.lstatSync(destDir).isDirectory()) {
        console.log('Destination directory does not exist.');
        return;
      }

      // Создаём потоки
      const readable = fs.createReadStream(src);
      const writable = fs.createWriteStream(destFile);

      // Соединяем потоки (чтение → запись)
      readable.pipe(writable);

      // После завершения копирования
      writable.on('finish', () => {
        console.log(`File copied successfully to "${destFile}"`);
      });

      // Обработка ошибок при потоках
      readable.on('error', err => console.error('Read error:', err.message));
      writable.on('error', err => console.error('Write error:', err.message));

    } catch (err) {
      console.error('Copy failed:', err.message);
    }
  },


  // ----------- Команда mv: перемещение файла (копия + удаление) -----------
  async mv(source, destinationDir) {
    if (!source || !destinationDir) return console.log('Usage: mv <source> <dest_dir>');

    const src = path.resolve(currentDir, source);
    const destDir = path.resolve(currentDir, destinationDir);
    const destFile = path.join(destDir, path.basename(source));

    try {
      const readable = fs.createReadStream(src);
      const writable = fs.createWriteStream(destFile);
      readable.pipe(writable);
      writable.on('finish', async () => {
        await fs.promises.unlink(src); // удаляем оригинал после копирования
        console.log(`File moved to "${destFile}"`);
      });
    } catch (err) {
      console.error('Move failed:', err.message);
    }
  },

  // ----------- Команда rm: удаление файла с подтверждением -----------
  async rm(...params) {
    if (!params[0]) return console.log('Usage: rm <filename>');
    const filePath = path.resolve(currentDir, params[0]);

    if (!fs.existsSync(filePath)) return console.log('File not found.');

    // Запрос подтверждения перед удалением
    rl.question(`Are you sure you want to delete "${params[0]}"? (y/n): `, async (answer) => {
      if (answer.toLowerCase() === 'y') {
        try {
          await fs.promises.unlink(filePath);
          console.log('File deleted.');
        } catch (err) {
          console.error('Delete failed:', err.message);
        }
      } else console.log('Cancelled.');
      rl.prompt();
    });
  },

  // ----------- Команда hash: вычисление SHA-256 для файла -----------
  async hash(...params) {
    if (!params[0]) return console.log('Usage: hash <filename>');

    const filePath = path.resolve(currentDir, params[0]);
    if (!fs.existsSync(filePath)) return console.log('File not found');

    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', chunk => hash.update(chunk));
    stream.on('end', () => console.log('SHA-256:', hash.digest('hex')));
  },

  // ----------- Компрессия файла с Brotli -----------
  async compress(source, dest) {
    if (!source || !dest) return console.log('Usage: compress <source> <dest>');
    const src = path.resolve(currentDir, source);
    const dst = path.resolve(currentDir, dest);

    const readStream = fs.createReadStream(src);
    const writeStream = fs.createWriteStream(dst);
    const brotli = createBrotliCompress();

    readStream.pipe(brotli).pipe(writeStream)
      .on('finish', () => console.log(`Compressed → ${dst}`));
  },

  // ----------- Декомпрессия Brotli-файла -----------
  async decompress(source, dest) {
    if (!source || !dest) return console.log('Usage: decompress <source> <dest>');
    const src = path.resolve(currentDir, source);
    const dst = path.resolve(currentDir, dest);

    const readStream = fs.createReadStream(src);
    const writeStream = fs.createWriteStream(dst);
    const brotli = createBrotliDecompress();

    readStream.pipe(brotli).pipe(writeStream)
      .on('finish', () => console.log(`Decompressed → ${dst}`));
  },

  // ----------- Команда os: вывод системной информации -----------
  async os(...params) {
    const flag = params[0];

    switch (flag) {
      case '--EOL': {
        console.log(`Default system End-Of-Line (EOL): ${JSON.stringify(os.EOL)}`);
        break;
      }
      case '--cpus': {
        const cpus = os.cpus();
        console.log(`Total CPUs: ${cpus.length}`);
        cpus.forEach((cpu, index) => {
          console.log(`CPU ${index + 1}: ${cpu.model} (${cpu.speed} MHz)`);
        });
        break;
      }
      case '--homedir': {
        console.log(`Home directory: ${os.homedir()}`);
        break;
      }
      case '--username': {
        console.log(`System username: ${os.userInfo().username}`);
        break;
      }
      case '--architecture': {
        console.log(`CPU architecture: ${os.arch()}`);
        break;
      }
      default: {
        console.log('Usage: os --EOL | --cpus | --homedir | --username | --architecture');
      }
    }
  },

  // ----------- Завершение работы программы -----------
  async exit() {
    rl.close();
  },
};
// ===================== ОБРАБОТКА ВВОДА ПОЛЬЗОВАТЕЛЯ =====================

// При вводе строки (пользовательская команда)
rl.on('line', async (input) => {
  // Удаляем лишние пробелы и разбиваем строку на части
  const [command, ...params] = input.trim().split(/\s+/);

  // Если строка пуста — просто обновляем приглашение
  if (!command) {
    rl.prompt();
    return;
  }

  // Проверяем, существует ли команда в объекте commands
  const cmd = commands[command];

  if (cmd) {
    try {
      // Если команда найдена — вызываем её с параметрами
      await cmd(...params);
    } catch (err) {
      // Обработка непредвиденных ошибок
      console.error('Command failed:', err.message);
    }
  } else {
    // Если команда не распознана — выводим подсказку
    console.log(`Unknown command: "${command}"`);
  }

  // После выполнения возвращаем приглашение к вводу
  rl.prompt();
});

// При закрытии интерфейса (например, командой exit)
rl.on('close', () => {
  console.log(`\nThank you for using File Manager, ${username}! Goodbye.`);
  process.exit(0);
});

// Запуск основного приглашения
rl.prompt();
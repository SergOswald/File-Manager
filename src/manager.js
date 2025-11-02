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



// 


/*
import readline from 'readline';
import os from 'os';
import path from 'path';
//import fs from 'fs';
import { fileURLToPath } from 'url';
import fs from 'fs';
import crypto from 'crypto';
import { createBrotliCompress } from 'zlib';
import { createBrotliDecompress } from 'zlib';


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
      case 'ls': {
        fs.readdir(currentDir, (err, files) => {
          if (err) return console.error('Error:', err.message);
          files.forEach(f => console.log(f));
          rl.prompt();
        });
        break;
      };

      case 'cd': {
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
      };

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
      };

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
      };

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
      };

      case 'mkdir': {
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
      };

      case 'rn': {
        if (params.length < 2) {
          console.log('Usage: rename <oldName> <newName>');
          rl.prompt();
          break;
        }

        const oldName = params[0];
        const newName = params[1];
        const oldPath = path.resolve(currentDir, oldName);
        const newPath = path.resolve(currentDir, newName);

        try {
          // Check if the source file exists
          await fs.promises.access(oldPath, fs.constants.F_OK);
        } catch {
          console.log(`File "${oldName}" does not exist.`);
          rl.prompt();
          break;
        }

        try {
          // Check if the destination already exists
          await fs.promises.access(newPath, fs.constants.F_OK);
          console.log(`Cannot rename: "${newName}" already exists.`);
          rl.prompt();
          break;
        } catch {
          // If access throws, destination doesn't exist — proceed
        }

        try {
          await fs.promises.rename(oldPath, newPath);
          console.log(`Renamed "${oldName}" → "${newName}" successfully.`);
        } catch (err) {
          console.log('Operation failed:', err.message);
        }

        rl.prompt();
        break;
      };

      case 'cp': {
        if (params.length < 2) {
          console.log('Usage: copy <sourceFile> <destinationDirectory>');
          rl.prompt();
          break;
        }

        const sourceFile = params[0];
        const destinationDir = params[1];

        const sourcePath = path.resolve(currentDir, sourceFile);
        const destDirPath = path.resolve(currentDir, destinationDir);
        const destFilePath = path.join(destDirPath, path.basename(sourceFile));

        try {
          // Check that source file exists
          await fs.promises.access(sourcePath, fs.constants.F_OK);

          // Check that destination directory exists
          const stat = await fs.promises.stat(destDirPath);
          if (!stat.isDirectory()) {
            console.log(`Destination "${destinationDir}" is not a directory.`);
            rl.prompt();
            break;
          }

          // Create readable and writable streams
          const readable = fs.createReadStream(sourcePath);
          const writable = fs.createWriteStream(destFilePath);

          // Copy with stream piping
          readable.pipe(writable);

          writable.on('finish', () => {
            console.log(`File copied to "${destFilePath}" successfully.`);
            rl.prompt();
          });

          readable.on('error', err => {
            console.log('Error reading source file:', err.message);
            rl.prompt();
          });

          writable.on('error', err => {
            console.log('Error writing destination file:', err.message);
            rl.prompt();
          });

        } catch (err) {
          console.log('Operation failed:', err.message);
          rl.prompt();
        }

        break;
      };

      case 'mv': {
        if (params.length < 2) {
          console.log('Usage: move <sourceFile> <destinationDirectory>');
          rl.prompt();
          break;
        }
      
        const sourceFile = params[0];
        const destinationDir = params[1];
      
        const sourcePath = path.resolve(currentDir, sourceFile);
        const destDirPath = path.resolve(currentDir, destinationDir);
        const destFilePath = path.join(destDirPath, path.basename(sourceFile));
      
        try {
          // Check that source file exists
          await fs.promises.access(sourcePath, fs.constants.F_OK);
      
          // Check that destination directory exists
          const stat = await fs.promises.stat(destDirPath);
          if (!stat.isDirectory()) {
            console.log(`Destination "${destinationDir}" is not a directory.`);
            rl.prompt();
            break;
          }
      
          // Create readable and writable streams
          const readable = fs.createReadStream(sourcePath);
          const writable = fs.createWriteStream(destFilePath);
      
          // Pipe data from source to destination
          readable.pipe(writable);
      
          writable.on('finish', async () => {
            try {
              await fs.promises.unlink(sourcePath); // delete the original file
              console.log(`File moved to "${destFilePath}" successfully.`);
            } catch (err) {
              console.log('Failed to delete original file:', err.message);
            }
            rl.prompt();
          });
      
          readable.on('error', err => {
            console.log('Error reading source file:', err.message);
            rl.prompt();
          });
      
          writable.on('error', err => {
            console.log('Error writing destination file:', err.message);
            rl.prompt();
          });
      
        } catch (err) {
          console.log('Operation failed:', err.message);
          rl.prompt();
        }
      
        break;
      };

      case 'rm': {
        if (!params[0]) {
          console.log('Usage: delete <filename>');
          rl.prompt();
          break;
        }
      
        const fileName = params[0];
        const filePath = path.resolve(currentDir, fileName);
      
        try {
          const stat = await fs.promises.stat(filePath);
          if (!stat.isFile()) {
            console.log(`"${fileName}" is not a file.`);
            rl.prompt();
            break;
          }
      
          // Ask for confirmation before deleting
          rl.question(`Are you sure you want to delete "${fileName}"? (y/n): `, async (answer) => {
            if (answer.toLowerCase() === 'y') {
              try {
                await fs.promises.unlink(filePath);
                console.log(`File "${fileName}" deleted successfully.`);
              } catch (err) {
                console.log('Operation failed:', err.message);
              }
            } else {
              console.log('Deletion cancelled.');
            }
            rl.prompt();
          });
      
        } catch (err) {
          if (err.code === 'ENOENT') {
            console.log(`File "${fileName}" not found.`);
          } else {
            console.log('Operation failed:', err.message);
          }
          rl.prompt();
        }
      
        break;
      };
      
      case 'hash': {
      if (params.length < 1) {
        console.error('Usage: hash <filename>');
        break;
      }

      const filePath = path.resolve(currentDir, params[0]);

      if (!fs.existsSync(filePath)) {
        console.error('File does not exist.');
        break;
      }

      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);

      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('end', () => {
        const fileHash = hash.digest('hex');
        console.log(`SHA-256 hash: ${fileHash}`);
        rl.prompt();
      });
      stream.on('error', (err) => console.error('Error reading file:', err));
      break;
      };

      case 'compress': {
      if (params.length < 2) {
        console.error('Usage: compress <source_file> <destination_file>');
        break;
      }

      const sourcePath = path.resolve(currentDir, params[0]);
      const destPath = path.resolve(currentDir, params[1]);

      if (!fs.existsSync(sourcePath)) {
        console.error('Source file does not exist.');
        break;
      }

      try {
        const readStream = fs.createReadStream(sourcePath);
        const writeStream = fs.createWriteStream(destPath);
        const brotli = createBrotliCompress();

        readStream
          .pipe(brotli)
          .pipe(writeStream)
          .on('finish', () => {
            console.log(`File compressed successfully to: ${destPath}`);
            rl.prompt();
          })
          .on('error', (err) => {
            console.error('Compression failed:', err.message);
          });

      } catch (err) {
        console.error('Error:', err.message);
      }

      break;
      };


      case 'decompress': {
      if (params.length < 2) {
        console.error('Usage: decompress <source_file> <destination_file>');
        break;
      }

      const sourcePath = path.resolve(currentDir, params[0]);
      const destPath = path.resolve(currentDir, params[1]);

      if (!fs.existsSync(sourcePath)) {
        console.error('Source file does not exist.');
        break;
      }

      try {
        const readStream = fs.createReadStream(sourcePath);
        const writeStream = fs.createWriteStream(destPath);
        const brotli = createBrotliDecompress();

        readStream
          .pipe(brotli)
          .pipe(writeStream)
          .on('finish', () => {
            console.log(`File decompressed successfully to: ${destPath}`);
            rl.prompt();
          })
          .on('error', (err) => {
            console.error('Decompression failed:', err.message);
          });

      } catch (err) {
        console.error('Error:', err.message);
      }

      break;
      };


      case 'exit': {
        rl.close();
        break;
      } ;

      default: {
        console.log(`Invalid input ${command}`);
        rl.prompt();
      };

  }
});

// ctr + C or exit

rl.on('close', () => {
  console.log(`Thank you for using File Manager, ${username}, goodbye!`);
  process.exit(0);
});

// npm run start -- --username=Serg

*/

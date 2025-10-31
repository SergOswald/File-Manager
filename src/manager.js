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

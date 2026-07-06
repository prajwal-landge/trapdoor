const fs = require('fs');
const path = require('path');

const distDir = path.join(__dirname, 'dist');
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir);
}

// Copy game files
const filesToCopy = ['index.html', 'game.js', 'style.css'];
filesToCopy.forEach(file => {
  fs.copyFileSync(path.join(__dirname, file), path.join(distDir, file));
});

console.log('Build completed successfully! Static files are in dist/');

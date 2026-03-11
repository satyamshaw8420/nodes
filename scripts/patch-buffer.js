// Patch for buffer-equal-constant-time to work with Node.js v25+
// Node.js v25 removed SlowBuffer from the buffer module.
const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'node_modules', 'buffer-equal-constant-time', 'index.js');

if (fs.existsSync(filePath)) {
    let content = fs.readFileSync(filePath, 'utf8');

    // Check if already patched
    if (!content.includes('SlowBuffer ? SlowBuffer.prototype')) {
        content = content.replace(
            'bufferEq.install = function() {\n  Buffer.prototype.equal = SlowBuffer.prototype.equal = function equal(that) {\n    return bufferEq(this, that);\n  };\n};',
            'bufferEq.install = function() {\n  Buffer.prototype.equal = bufferEq;\n  if (SlowBuffer) {\n    SlowBuffer.prototype.equal = bufferEq;\n  }\n};'
        );
        content = content.replace(
            'var origBufEqual = Buffer.prototype.equal;\nvar origSlowBufEqual = SlowBuffer.prototype.equal;\nbufferEq.restore = function() {\n  Buffer.prototype.equal = origBufEqual;\n  SlowBuffer.prototype.equal = origSlowBufEqual;\n};',
            'var origBufEqual = Buffer.prototype.equal;\nvar origSlowBufEqual = SlowBuffer ? SlowBuffer.prototype.equal : undefined;\nbufferEq.restore = function() {\n  Buffer.prototype.equal = origBufEqual;\n  if (SlowBuffer && origSlowBufEqual) {\n    SlowBuffer.prototype.equal = origSlowBufEqual;\n  }\n};'
        );

        fs.writeFileSync(filePath, content, 'utf8');
        console.log('Patched buffer-equal-constant-time for Node.js v25+ compatibility');
    } else {
        console.log('buffer-equal-constant-time already patched');
    }
} else {
    console.log('buffer-equal-constant-time not found, skipping patch');
}

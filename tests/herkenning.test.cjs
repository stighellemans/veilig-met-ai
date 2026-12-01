const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const context = vm.createContext({});
const engine = path.join(__dirname, '..', 'extensie', 'engine');
for (const name of ['phone.js', 'matching.js']) {
  vm.runInContext(fs.readFileSync(path.join(engine, name), 'utf8'), context);
}
const detect = vm.runInContext(
  "(text, value) => intervals(text, searchRules([{kind: 'automatic', value}])).map(({a,b}) => text.slice(a,b))",
  context
);

test('Een rijksregisternummer valt uitsluitend onder de eigen schakelaar', () => {
  for (let year = 0; year < 100; year++) {
    for (let month = 1; month <= 12; month++) {
      const prefix = [year, month, 17].map(n => String(n).padStart(2, '0')).join('') + '151';
      const checksum = 97 - Number((year % 2 ? '2' : '') + prefix) % 97;
      const number = prefix + String(checksum).padStart(2, '0');
      for (const format of ['$1$2$3$4$5', '$1.$2.$3-$4.$5', '$1 $2 $3 $4 $5']) {
        const sample = number.replace(/(..)(..)(..)(...)(..)/, format);
        assert.deepEqual(Array.from(detect(sample, 'rrn')), [sample]);
        assert.equal(detect(sample, 'phone').length, 0);
      }
      assert.equal(detect(prefix + '00', 'rrn').length, 0);
    }
  }
});

test('Telefoonnummers met landcode, Belgische schrijfwijzen en aangrenzende tabelcellen', () => {
  for (const sample of ['0470/12.34.56', '(02) 555 12 34', '+32 (0)470 12 34 56', '0032 470 12 34 56', '+44 20 7946 0958']) {
    assert.deepEqual(Array.from(detect('Tel. ' + sample + '.', 'phone')), [sample]);
  }
  const numbers = ['0470 12 34 56', '0499 12 34 56'];
  assert.deepEqual(Array.from(detect(numbers.join(' '), 'phone')), numbers);
  assert.equal(detect('01/12/2026, 14:31, 112 en REF0470123456END', 'phone').length, 0);
});

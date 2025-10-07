
import { deterministicEncryptionService } from './server/services/deterministicEncryption.js';

const encryptedValues = [
  'det:2bf04409bbc06e0e574ab926a51462de:75dcd9305b8cab570c36557e95b545c4',
  'det:00e5a19cc3f70c6aede4fd80762396de:df3b1e822aeef98c60743ab8698a2159'
];

console.log('Testing decryption of encrypted values:\n');

encryptedValues.forEach((encrypted, index) => {
  try {
    const decrypted = deterministicEncryptionService.decryptDeterministic(encrypted);
    console.log(`Value ${index + 1}:`);
    console.log(`  Encrypted: ${encrypted}`);
    console.log(`  Decrypted: ${decrypted}`);
    console.log(`  Matches +19999999999: ${decrypted === '+19999999999'}`);
    console.log();
  } catch (error) {
    console.log(`Value ${index + 1}: Failed to decrypt - ${error.message}`);
  }
});

// Also test encrypting +19999999999 to see what it should produce
try {
  const testEncrypted = deterministicEncryptionService.encryptDeterministic('+19999999999');
  console.log('Test encryption of +19999999999:');
  console.log(`  Result: ${testEncrypted}`);
  console.log(`  Matches value 1: ${testEncrypted === encryptedValues[0]}`);
  console.log(`  Matches value 2: ${testEncrypted === encryptedValues[1]}`);
} catch (error) {
  console.log(`Failed to encrypt test value: ${error.message}`);
}

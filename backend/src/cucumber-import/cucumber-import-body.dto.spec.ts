import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CucumberImportBodyDto } from './dto/cucumber-import-body.dto';

describe('CucumberImportBodyDto', () => {
  it('accepts hierarchy import payload fields', async () => {
    const body = plainToInstance(CucumberImportBodyDto, {
      cucumberProjectId: 'proj-1',
      importMode: 'selected-scenarios',
      testSuiteId: 7,
      destinationParentFolderId: 12,
      destinationNewFolderName: 'Imported from Cucumber',
      scenarios: [],
      scenarioFolderPaths: {
        'scn-1': ['Checkout', 'Refunds'],
      },
    });

    const errors = await validate(body);

    expect(errors).toEqual([]);
  });

  it('rejects invalid importMode', async () => {
    const body = plainToInstance(CucumberImportBodyDto, {
      cucumberProjectId: 'proj-1',
      importMode: 'invalid-mode',
      testSuiteId: 7,
      scenarios: [],
    });

    const errors = await validate(body);

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ property: 'importMode' }),
      ]),
    );
  });
});

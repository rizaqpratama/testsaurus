import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { TestRunsController } from './test-runs.controller';
import { TestRunsService } from './test-runs.service';
import { StorageService } from '../storage/storage.service';
import { UploadUrlSignerService } from '../storage/upload-url-signer.service';
import { UsersService } from '../users/users.service';

describe('TestRunsController', () => {
  let controller: TestRunsController;
  let storage: { getObjectStream: vi.Mock };
  let urlSigner: { verify: vi.Mock };

  const mockRes = () => {
    const res: any = {
      setHeader: vi.fn(),
    };
    return res;
  };

  beforeEach(async () => {
    storage = { getObjectStream: vi.fn() };
    urlSigner = { verify: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TestRunsController],
      providers: [
        { provide: TestRunsService, useValue: {} },
        { provide: StorageService, useValue: storage },
        { provide: UploadUrlSignerService, useValue: urlSigner },
        { provide: DataSource, useValue: { getRepository: vi.fn() } },
        { provide: UsersService, useValue: { getUserProjectRoles: vi.fn() } },
        Reflector,
      ],
    }).compile();

    controller = module.get<TestRunsController>(TestRunsController);
  });

  describe('serveFile (GET /uploads/*key)', () => {
    it('streams the object when the signature is valid', async () => {
      urlSigner.verify.mockReturnValue(true);
      const body = { pipe: vi.fn() };
      storage.getObjectStream.mockResolvedValue({ body, contentType: 'image/png', contentLength: '10' });
      const res = mockRes();

      await controller.serveFile('key-a.png', '1234', 'sig-value', res);

      expect(urlSigner.verify).toHaveBeenCalledWith('key-a.png', 1234, 'sig-value');
      expect(storage.getObjectStream).toHaveBeenCalledWith('key-a.png');
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'image/png');
      expect(body.pipe).toHaveBeenCalledWith(res);
    });

    it('joins array-form keys (nested paths) before verifying and streaming', async () => {
      urlSigner.verify.mockReturnValue(true);
      const body = { pipe: vi.fn() };
      storage.getObjectStream.mockResolvedValue({ body, contentType: 'image/png', contentLength: null });
      const res = mockRes();

      await controller.serveFile(['sub', 'key-a.png'], '1234', 'sig-value', res);

      expect(urlSigner.verify).toHaveBeenCalledWith('sub/key-a.png', 1234, 'sig-value');
      expect(storage.getObjectStream).toHaveBeenCalledWith('sub/key-a.png');
    });

    it('throws ForbiddenException and never touches storage when the signature is invalid', async () => {
      urlSigner.verify.mockReturnValue(false);
      const res = mockRes();

      await expect(controller.serveFile('key-a.png', '1234', 'bad-sig', res)).rejects.toThrow(ForbiddenException);
      expect(storage.getObjectStream).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when exp/sig are missing entirely', async () => {
      urlSigner.verify.mockReturnValue(false);
      const res = mockRes();

      await expect(controller.serveFile('key-a.png', undefined as any, undefined as any, res)).rejects.toThrow(ForbiddenException);
      expect(storage.getObjectStream).not.toHaveBeenCalled();
    });
  });
});

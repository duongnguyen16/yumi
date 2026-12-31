import { Types } from 'mongoose';
import {
  LocationStatus,
  UserRole,
  UserStatus,
} from 'src/common/schemas/common.enums';
import { ClaimService } from './claim.service';

function query<T>(value: T) {
  return {
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(value),
  };
}

const eligibleUser = {
  role: UserRole.VENDOR,
  status: UserStatus.ACTIVE,
  phoneVerified: true,
};

function attachUserModel(service: ClaimService, user = eligibleUser) {
  const userModel = {
    findById: jest.fn().mockReturnValue(query(user)),
  };
  Object.assign(service, { userModel });
  return userModel;
}

describe('Kiểm thử ClaimService', () => {
  it('không upload ảnh khi địa điểm đã có chủ sở hữu', async () => {
    const locationId = new Types.ObjectId();
    const vendorId = new Types.ObjectId();
    const ownershipImages = { uploadMany: jest.fn() };
    const service = new ClaimService(
      {
        findById: jest.fn().mockReturnValue(
          query({
            _id: locationId,
            status: LocationStatus.PUBLISHED,
            ownerId: new Types.ObjectId(),
          }),
        ),
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { notify: jest.fn() } as never,
      { sendOtp: jest.fn() } as never,
      ownershipImages as never,
    );
    attachUserModel(service);

    const result = await service.submitWithImages(
      {
        locationId: String(locationId),
        evidenceFiles: [
          {
            geo: { type: 'Point', coordinates: [106.7, 10.7] },
            capturedAt: new Date().toISOString(),
            metadata: { siteCode: 'CLG-ABC123' },
          },
        ],
      },
      String(vendorId),
      [{} as Express.Multer.File],
    );

    expect(result).toMatchObject({ success: false, statusCode: 409 });
    expect(ownershipImages.uploadMany).not.toHaveBeenCalled();
  });

  it('khởi tạo phiên claim đã xác thực cho địa điểm công khai chưa có chủ', async () => {
    const locationId = new Types.ObjectId();
    const vendorId = new Types.ObjectId();
    const locationModel = {
      findById: jest.fn().mockReturnValue(
        query({
          _id: locationId,
          name: 'Quán cà phê Campus',
          status: LocationStatus.PUBLISHED,
          ownerId: null,
          phone: '0901000000',
        }),
      ),
    };
    const claimModel = { exists: jest.fn().mockResolvedValue(null) };
    const requestAccessModel = { exists: jest.fn().mockResolvedValue(null) };
    const sessionModel = { findOneAndUpdate: jest.fn().mockResolvedValue({}) };
    const notification = { notify: jest.fn() };
    const sms = { sendOtp: jest.fn().mockResolvedValue(undefined) };
    const service = new ClaimService(
      locationModel as never,
      claimModel as never,
      requestAccessModel as never,
      sessionModel as never,
      {} as never,
      notification as never,
      sms as never,
      {} as never,
    );
    attachUserModel(service, {
      ...eligibleUser,
      role: UserRole.CUSTOMER,
    });

    const result = await service.start(String(locationId), String(vendorId));

    expect(result).toMatchObject({ success: true, otpRequired: true });
    expect(result.siteCode).toMatch(/^CLG-[A-Z0-9]{6}$/);
    expect(sms.sendOtp).toHaveBeenCalledWith(
      '0901000000',
      expect.stringMatching(/^\d{6}$/),
    );
    expect(sessionModel.findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it('chặn claim mới khi đã có yêu cầu chờ trong cùng vị trí', async () => {
    const locationId = new Types.ObjectId();
    const vendorId = new Types.ObjectId();
    const locationModel = {
      findById: jest.fn().mockReturnValue(
        query({
          _id: locationId,
          status: LocationStatus.PUBLISHED,
          ownerId: null,
          phone: '0901000000',
        }),
      ),
    };
    const claimModel = {
      exists: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
    };
    const requestAccessModel = { exists: jest.fn().mockResolvedValue(null) };
    const sessionModel = { findOneAndUpdate: jest.fn() };
    const notification = { notify: jest.fn() };
    const sms = { sendOtp: jest.fn() };
    const service = new ClaimService(
      locationModel as never,
      claimModel as never,
      requestAccessModel as never,
      sessionModel as never,
      {} as never,
      notification as never,
      sms as never,
      {} as never,
    );
    attachUserModel(service);

    const result = await service.start(String(locationId), String(vendorId));

    expect(result).toMatchObject({ success: false, statusCode: 409 });
    expect(sessionModel.findOneAndUpdate).not.toHaveBeenCalled();
    expect(sms.sendOtp).not.toHaveBeenCalled();
  });

  it('gửi claim kèm ảnh và giấy phép mà không thay đổi chủ sở hữu địa điểm', async () => {
    const locationId = new Types.ObjectId();
    const vendorId = new Types.ObjectId();
    const location = {
      _id: locationId,
      name: 'Quán cà phê Campus',
      status: LocationStatus.PUBLISHED,
      ownerId: null,
    };
    const locationModel = {
      findById: jest.fn().mockReturnValue(query(location)),
    };
    const claimModel = {
      exists: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(),
        status: 'PENDING',
      }),
    };
    const requestAccessModel = { exists: jest.fn().mockResolvedValue(null) };
    const sessionModel = {
      findOne: jest.fn().mockReturnValue(
        query({
          _id: new Types.ObjectId(),
          siteCode: 'CLG-ABC123',
          otpRequired: false,
          otpVerified: false,
        }),
      ),
      deleteOne: jest.fn().mockReturnValue(query({})),
    };
    const notification = { notify: jest.fn().mockResolvedValue(undefined) };
    const sms = { sendOtp: jest.fn() };
    const photo = { originalname: 'proof.jpg' } as Express.Multer.File;
    const license = { originalname: 'license.jpg' } as Express.Multer.File;
    const proofUrl = 'https://example.com/proof.jpg';
    const licenseUrl = 'https://example.com/license.jpg';
    const ownershipImages = {
      uploadMany: jest.fn().mockResolvedValue([proofUrl, licenseUrl]),
    };
    const service = new ClaimService(
      locationModel as never,
      claimModel as never,
      requestAccessModel as never,
      sessionModel as never,
      {} as never,
      notification as never,
      sms as never,
      ownershipImages as never,
    );
    attachUserModel(service);

    const result = await service.submitWithImages(
      {
        locationId: String(locationId),
        evidenceFiles: [
          {
            geo: { type: 'Point', coordinates: [105.5, 21.0] },
            capturedAt: '2026-07-10T08:00:00.000Z',
            metadata: { siteCode: 'CLG-ABC123' },
          },
        ],
      },
      String(vendorId),
      [photo],
      license,
    );

    expect(ownershipImages.uploadMany).toHaveBeenCalledWith(String(vendorId), [
      photo,
      license,
    ]);
    expect(result).toMatchObject({
      success: true,
      claim: { status: 'PENDING' },
    });
    expect(claimModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        evidenceFiles: [
          expect.objectContaining({
            url: proofUrl,
            fileType: 'IMAGE',
            metadata: expect.objectContaining({
              siteCodeVerified: true,
            }),
          }),
        ],
        vendorId,
        locationId,
        licenseUrl,
        otpVerified: false,
        status: 'PENDING',
      }),
    );
    const createdClaim = claimModel.create.mock.calls[0][0];
    expect(createdClaim.evidenceFiles[0].metadata.siteCode).toBeUndefined();
    expect(location.ownerId).toBeNull();
    expect(notification.notify).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['thiếu siteCode', undefined],
    ['siteCode không khớp', 'CLG-WRONG1'],
  ])('không tạo claim khi metadata %s', async (_label, siteCode) => {
    const locationId = new Types.ObjectId();
    const vendorId = new Types.ObjectId();
    const locationModel = {
      findById: jest.fn().mockReturnValue(
        query({
          _id: locationId,
          name: 'Quán cà phê Campus',
          status: LocationStatus.PUBLISHED,
          ownerId: null,
        }),
      ),
    };
    const claimModel = {
      exists: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(),
        status: 'PENDING',
      }),
    };
    const requestAccessModel = { exists: jest.fn().mockResolvedValue(null) };
    const sessionModel = {
      findOne: jest.fn().mockReturnValue(
        query({
          _id: new Types.ObjectId(),
          siteCode: 'CLG-ABC123',
          otpRequired: false,
          otpVerified: false,
        }),
      ),
      deleteOne: jest.fn().mockReturnValue(query({})),
    };
    const notification = { notify: jest.fn() };
    const sms = { sendOtp: jest.fn() };
    const service = new ClaimService(
      locationModel as never,
      claimModel as never,
      requestAccessModel as never,
      sessionModel as never,
      {} as never,
      notification as never,
      sms as never,
      {} as never,
    );
    attachUserModel(service);

    const result = await service.submit(
      {
        locationId: String(locationId),
        evidenceFiles: [
          {
            url: 'https://example.com/proof.jpg',
            fileType: 'IMAGE',
            geo: { type: 'Point', coordinates: [105.5, 21.0] },
            capturedAt: '2026-07-10T08:00:00.000Z',
            ...(siteCode ? { metadata: { siteCode } } : {}),
          },
        ],
      },
      String(vendorId),
    );

    expect(result).toMatchObject({ success: false, statusCode: 400 });
    expect(claimModel.create).not.toHaveBeenCalled();
    expect(sessionModel.deleteOne).not.toHaveBeenCalled();
  });

  it('không nhận siteCode từ ảnh thiếu dữ liệu chụp tại chỗ', async () => {
    const locationId = new Types.ObjectId();
    const vendorId = new Types.ObjectId();
    const locationModel = {
      findById: jest.fn().mockReturnValue(
        query({
          _id: locationId,
          name: 'Quán cà phê Campus',
          status: LocationStatus.PUBLISHED,
          ownerId: null,
        }),
      ),
    };
    const claimModel = {
      exists: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(),
        status: 'PENDING',
      }),
    };
    const requestAccessModel = { exists: jest.fn().mockResolvedValue(null) };
    const sessionModel = {
      findOne: jest.fn().mockReturnValue(
        query({
          _id: new Types.ObjectId(),
          siteCode: 'CLG-ABC123',
          otpRequired: false,
          otpVerified: false,
        }),
      ),
      deleteOne: jest.fn().mockReturnValue(query({})),
    };
    const notification = { notify: jest.fn().mockResolvedValue(undefined) };
    const sms = { sendOtp: jest.fn() };
    const service = new ClaimService(
      locationModel as never,
      claimModel as never,
      requestAccessModel as never,
      sessionModel as never,
      {} as never,
      notification as never,
      sms as never,
      {} as never,
    );
    attachUserModel(service);

    const result = await service.submit(
      {
        locationId: String(locationId),
        evidenceFiles: [
          {
            url: 'https://example.com/on-site.jpg',
            fileType: 'IMAGE',
            geo: { type: 'Point', coordinates: [105.5, 21.0] },
            capturedAt: '2026-07-10T08:00:00.000Z',
          },
          {
            url: 'https://example.com/uploaded.jpg',
            fileType: 'IMAGE',
            metadata: { siteCode: 'CLG-ABC123' },
          },
        ],
      },
      String(vendorId),
    );

    expect(result).toMatchObject({ success: false, statusCode: 400 });
    expect(claimModel.create).not.toHaveBeenCalled();
  });

  it.each([
    ['tài khoản Admin', { ...eligibleUser, role: UserRole.ADMIN }],
    [
      'tài khoản chưa xác minh số điện thoại',
      { ...eligibleUser, phoneVerified: false },
    ],
    [
      'tài khoản không còn active',
      { ...eligibleUser, status: UserStatus.WARNED },
    ],
  ])('chặn %s bắt đầu claim', async (_label, user) => {
    const locationId = new Types.ObjectId();
    const vendorId = new Types.ObjectId();
    const locationModel = {
      findById: jest.fn().mockReturnValue(
        query({
          _id: locationId,
          status: LocationStatus.PUBLISHED,
          ownerId: null,
          phone: '0901000000',
        }),
      ),
    };
    const claimModel = { exists: jest.fn().mockResolvedValue(null) };
    const requestAccessModel = { exists: jest.fn().mockResolvedValue(null) };
    const sessionModel = { findOneAndUpdate: jest.fn() };
    const notification = { notify: jest.fn() };
    const sms = { sendOtp: jest.fn() };
    const service = new ClaimService(
      locationModel as never,
      claimModel as never,
      requestAccessModel as never,
      sessionModel as never,
      {} as never,
      notification as never,
      sms as never,
      {} as never,
    );
    const userModel = attachUserModel(service, user);

    const result = await service.start(String(locationId), String(vendorId));

    expect(result).toMatchObject({ success: false, statusCode: 403 });
    expect(userModel.findById).toHaveBeenCalledWith(String(vendorId));
    expect(locationModel.findById).not.toHaveBeenCalled();
    expect(sessionModel.findOneAndUpdate).not.toHaveBeenCalled();
    expect(sms.sendOtp).not.toHaveBeenCalled();
  });

  it('kiểm tra lại eligibility trước khi submit claim', async () => {
    const locationId = new Types.ObjectId();
    const vendorId = new Types.ObjectId();
    const locationModel = { findById: jest.fn() };
    const claimModel = { exists: jest.fn() };
    const requestAccessModel = { exists: jest.fn() };
    const sessionModel = { findOne: jest.fn(), deleteOne: jest.fn() };
    const notification = { notify: jest.fn() };
    const sms = { sendOtp: jest.fn() };
    const service = new ClaimService(
      locationModel as never,
      claimModel as never,
      requestAccessModel as never,
      sessionModel as never,
      {} as never,
      notification as never,
      sms as never,
      {} as never,
    );
    attachUserModel(service, { ...eligibleUser, phoneVerified: false });

    const result = await service.submit(
      {
        locationId: String(locationId),
        evidenceFiles: [],
      },
      String(vendorId),
    );

    expect(result).toMatchObject({ success: false, statusCode: 403 });
    expect(locationModel.findById).not.toHaveBeenCalled();
    expect(sessionModel.findOne).not.toHaveBeenCalled();
  });
});

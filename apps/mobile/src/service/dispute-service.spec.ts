jest.mock("./aixos", () => ({
  __esModule: true,
  default: {
    post: jest.fn(),
  },
}));

import api from "./aixos";
import { addDisputeEvidence } from "./disputeService";
import type { PendingOwnershipEvidence } from "./ownershipImageService";

class RecordingFormData {
  entries: Array<[string, unknown]> = [];
  append(name: string, value: unknown) {
    this.entries.push([name, value]);
  }
}

describe("addDisputeEvidence", () => {
  const originalFormData = global.FormData;

  beforeAll(() => {
    global.FormData = RecordingFormData as unknown as typeof FormData;
  });

  afterAll(() => {
    global.FormData = originalFormData;
  });

  it("gửi bằng chứng mới vào endpoint của tranh chấp", async () => {
    (api.post as jest.Mock).mockResolvedValue({ data: { success: true } });
    const evidenceFiles: PendingOwnershipEvidence[] = [
      {
        uri: "file:///proof.jpg",
        fileName: "proof.jpg",
        mimeType: "image/jpeg",
        fileSize: 1024,
        capturedAt: "2026-07-23T08:00:00.000Z",
      },
    ];

    await addDisputeEvidence("dispute-1", evidenceFiles);

    const formData = (api.post as jest.Mock).mock.calls[0][1] as RecordingFormData;
    expect(api.post).toHaveBeenCalledWith(
      "/disputes/dispute-1/evidence",
      formData,
      { headers: { "Content-Type": "multipart/form-data" } },
    );
    expect(formData.entries[0]).toEqual([
      "data",
      JSON.stringify({
        evidenceFiles: [{ capturedAt: "2026-07-23T08:00:00.000Z" }],
      }),
    ]);
    expect(formData.entries[1][0]).toBe("images");
  });
});

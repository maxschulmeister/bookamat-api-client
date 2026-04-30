import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { BookamatClient } from "../../src/client";
import * as assets from "../../src/endpoints/assets";

const validOptions = {
  year: "2024",
  username: "testuser",
  apiKey: "testkey",
};

type FetchCall = {
  url: string;
  init?: RequestInit;
};

const makeAssetResponse = (id: number) => ({
  id,
  title: `Asset ${id}`,
  date_purchase: "2024-01-01",
  amount_after_tax: "1000.00",
  deductibility_years: 3,
  deductibility_type: { id: 1, name: "Linear" },
  costaccount: { id: 2388, name: "Betriebs- und Geschaeftsausstattung" },
});

function makeFetchMock(response: any, calls: FetchCall[] = []) {
  const fn = async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return response;
  };
  (fn as any).preconnect = () => Promise.resolve();
  return fn as unknown as typeof fetch;
}

function makeFetchMockSequence(responses: any[], calls: FetchCall[] = []) {
  let call = 0;
  const fn = async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    if (call < responses.length) {
      return responses[call++];
    }
    throw new Error("fetch called too many times");
  };
  (fn as any).preconnect = () => Promise.resolve();
  return fn as unknown as typeof fetch;
}

describe("endpoints/assets", () => {
  let originalFetch: typeof globalThis.fetch;
  let client: BookamatClient;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    client = new BookamatClient(validOptions);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test("getAssets uses the inventories endpoint", async () => {
    const fetchCalls: FetchCall[] = [];
    const assetsPage = {
      ok: true,
      status: 200,
      headers: { get: () => "100" },
      json: async () => ({ results: [makeAssetResponse(1)], next: null }),
    };
    globalThis.fetch = makeFetchMockSequence([assetsPage], fetchCalls);
    const result = await assets.getAssets.call(client, {});

    expect(result[0].id).toBe(1);
    expect(fetchCalls[0]?.url).toContain("/inventories/");
    expect(fetchCalls[0]?.url).toContain("page=1");
  });

  test("createAsset posts and returns asset", async () => {
    const fetchCalls: FetchCall[] = [];
    globalThis.fetch = makeFetchMock(
      {
        ok: true,
        status: 201,
        headers: { get: () => "100" },
        json: async () => makeAssetResponse(2),
      },
      fetchCalls,
    );
    const result = await assets.createAsset.call(client, {
      title: "Asset",
      date_purchase: "2024-01-01",
      amount_after_tax: "100.00",
      deductibility_years: 3,
      deductibility_type: 1,
      costaccount: 2388,
    });

    expect(result.id).toBe(2);
    expect(fetchCalls[0]?.url).toContain("/inventories/");
    expect(fetchCalls[0]?.init?.method).toBe("POST");
    expect(fetchCalls[0]?.init?.body).toBe(
      JSON.stringify({
        title: "Asset",
        date_purchase: "2024-01-01",
        amount_after_tax: "100.00",
        deductibility_years: 3,
        deductibility_type: 1,
        costaccount: 2388,
      }),
    );
  });

  test("getAssetDetails returns asset", async () => {
    const fetchCalls: FetchCall[] = [];
    globalThis.fetch = makeFetchMock(
      {
        ok: true,
        status: 200,
        headers: { get: () => "100" },
        json: async () => makeAssetResponse(3),
      },
      fetchCalls,
    );
    const result = await assets.getAssetDetails.call(client, 3);

    expect(result.id).toBe(3);
    expect(fetchCalls[0]?.url).toContain("/inventory/3/");
  });

  test("updateAsset puts and returns asset", async () => {
    const fetchCalls: FetchCall[] = [];
    globalThis.fetch = makeFetchMock(
      {
        ok: true,
        status: 200,
        headers: { get: () => "100" },
        json: async () => ({ ...makeAssetResponse(4), title: "Updated" }),
      },
      fetchCalls,
    );
    const result = await assets.updateAsset.call(client, 4, {
      title: "Updated",
    });

    expect(result.id).toBe(4);
    expect(fetchCalls[0]?.url).toContain("/inventory/4/");
    expect(fetchCalls[0]?.init?.method).toBe("PUT");
  });

  test("partiallyUpdateAsset patches and returns asset", async () => {
    const fetchCalls: FetchCall[] = [];
    globalThis.fetch = makeFetchMock(
      {
        ok: true,
        status: 200,
        headers: { get: () => "100" },
        json: async () => ({ ...makeAssetResponse(5), title: "Partial" }),
      },
      fetchCalls,
    );
    const result = await assets.partiallyUpdateAsset.call(client, 5, {
      title: "Partial",
    });

    expect(result.id).toBe(5);
    expect(fetchCalls[0]?.url).toContain("/inventory/5/");
    expect(fetchCalls[0]?.init?.method).toBe("PATCH");
  });

  test("deleteAsset calls DELETE and returns void", async () => {
    const fetchCalls: FetchCall[] = [];
    globalThis.fetch = makeFetchMock(
      {
        ok: true,
        status: 204,
        headers: { get: () => "0" },
        json: async () => undefined,
      },
      fetchCalls,
    );
    const result = await assets.deleteAsset.call(client, 6);

    expect(result).toBeUndefined();
    expect(fetchCalls[0]?.url).toContain("/inventory/6/");
    expect(fetchCalls[0]?.init?.method).toBe("DELETE");
  });

  test("listAssetAttachments uses the inventories attachment endpoint", async () => {
    const fetchCalls: FetchCall[] = [];
    const attachmentsPage = {
      ok: true,
      status: 200,
      headers: { get: () => "100" },
      json: async () => ({
        results: [{ id: 7, inventory: 1, name: "invoice.pdf", size: 123 }],
        next: null,
      }),
    };
    globalThis.fetch = makeFetchMockSequence([attachmentsPage], fetchCalls);
    const result = await assets.listAssetAttachments.call(client, {
      inventory: 1,
    });

    expect(result[0].id).toBe(7);
    expect(result[0].inventory).toBe(1);
    expect(fetchCalls[0]?.url).toContain("/inventories/attachments/");
    expect(fetchCalls[0]?.url).toContain("inventory=1");
  });

  test("addAssetAttachment posts and returns attachment", async () => {
    const fetchCalls: FetchCall[] = [];
    globalThis.fetch = makeFetchMock(
      {
        ok: true,
        status: 201,
        headers: { get: () => "100" },
        json: async () => ({
          id: 8,
          inventory: 1,
          name: "invoice.pdf",
          size: 123,
        }),
      },
      fetchCalls,
    );
    const result = await assets.addAssetAttachment.call(client, {
      inventory: 1,
      name: "invoice.pdf",
      file: "base64",
    });

    expect(result.id).toBe(8);
    expect(fetchCalls[0]?.url).toContain("/inventories/attachments/");
    expect(fetchCalls[0]?.init?.method).toBe("POST");
  });

  test("getAssetAttachmentDetails returns attachment", async () => {
    const fetchCalls: FetchCall[] = [];
    globalThis.fetch = makeFetchMock(
      {
        ok: true,
        status: 200,
        headers: { get: () => "100" },
        json: async () => ({
          id: 9,
          inventory: 1,
          name: "invoice.pdf",
          size: 123,
        }),
      },
      fetchCalls,
    );
    const result = await assets.getAssetAttachmentDetails.call(client, 9);

    expect(result.id).toBe(9);
    expect(result.inventory).toBe(1);
    expect(fetchCalls[0]?.url).toContain("/inventories/attachments/9/");
  });

  test("updateAssetAttachment puts and returns attachment", async () => {
    const fetchCalls: FetchCall[] = [];
    globalThis.fetch = makeFetchMock(
      {
        ok: true,
        status: 200,
        headers: { get: () => "100" },
        json: async () => ({
          id: 10,
          inventory: 1,
          name: "updated.pdf",
          size: 123,
        }),
      },
      fetchCalls,
    );
    const result = await assets.updateAssetAttachment.call(client, 10, {
      inventory: 1,
      name: "updated.pdf",
      file: "base64-updated",
    });

    expect(result.id).toBe(10);
    expect(fetchCalls[0]?.url).toContain("/inventories/attachments/10/");
    expect(fetchCalls[0]?.init?.method).toBe("PUT");
    expect(fetchCalls[0]?.init?.body).toBe(
      JSON.stringify({
        inventory: 1,
        name: "updated.pdf",
        file: "base64-updated",
      }),
    );
  });

  test("partiallyUpdateAssetAttachment patches and returns attachment", async () => {
    const fetchCalls: FetchCall[] = [];
    globalThis.fetch = makeFetchMock(
      {
        ok: true,
        status: 200,
        headers: { get: () => "100" },
        json: async () => ({
          id: 11,
          inventory: 1,
          name: "partial.pdf",
          size: 123,
        }),
      },
      fetchCalls,
    );
    const result = await assets.partiallyUpdateAssetAttachment.call(
      client,
      11,
      { name: "partial.pdf", file: "base64-partial" },
    );

    expect(result.id).toBe(11);
    expect(fetchCalls[0]?.url).toContain("/inventories/attachments/11/");
    expect(fetchCalls[0]?.init?.method).toBe("PATCH");
    expect(fetchCalls[0]?.init?.body).toBe(
      JSON.stringify({
        name: "partial.pdf",
        file: "base64-partial",
      }),
    );
  });

  test("deleteAssetAttachment calls DELETE and returns void", async () => {
    const fetchCalls: FetchCall[] = [];
    globalThis.fetch = makeFetchMock(
      {
        ok: true,
        status: 204,
        headers: { get: () => "0" },
        json: async () => undefined,
      },
      fetchCalls,
    );
    const result = await assets.deleteAssetAttachment.call(client, 12);

    expect(result).toBeUndefined();
    expect(fetchCalls[0]?.url).toContain("/inventories/attachments/12/");
    expect(fetchCalls[0]?.init?.method).toBe("DELETE");
  });

  test("downloadAssetAttachment returns file string", async () => {
    const fetchCalls: FetchCall[] = [];
    globalThis.fetch = makeFetchMock(
      {
        ok: true,
        status: 200,
        headers: { get: () => "100" },
        json: async () => ({ file: "base64string" }),
      },
      fetchCalls,
    );
    const result = await assets.downloadAssetAttachment.call(client, 13);

    expect(result.file).toBe("base64string");
    expect(fetchCalls[0]?.url).toContain(
      "/inventories/attachments/13/download/",
    );
  });

  test("downloadAssetAttachment throws if file missing", async () => {
    globalThis.fetch = makeFetchMock({
      ok: true,
      status: 200,
      headers: { get: () => "100" },
      json: async () => ({}),
    });
    await expect(
      assets.downloadAssetAttachment.call(client, 14),
    ).rejects.toThrow();
  });

  test("createAsset propagates server errors", async () => {
    globalThis.fetch = makeFetchMock({
      ok: false,
      status: 500,
      text: async () => "server error",
      headers: { get: () => "0" },
    });

    await expect(
      assets.createAsset.call(client, {
        title: "Asset",
        date_purchase: "2024-01-01",
        amount_after_tax: "100.00",
        deductibility_years: 3,
        deductibility_type: 1,
        costaccount: 2388,
      }),
    ).rejects.toThrow("HTTP 500");
  });
});

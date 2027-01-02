import assert from "node:assert/strict";
import { test } from "node:test";
import { HostIndex } from "../../src/termius/host-index.ts";

function fixture() {
	const requests: Array<{
		sync: boolean;
		resolve: (response: Record<string, unknown>) => void;
		reject: (error: Error) => void;
	}> = [];
	const index = new HostIndex((sync) => new Promise((resolve, reject) => {
		requests.push({ sync, resolve, reject });
	}));
	return { index, requests };
}

function hosts(label: string) {
	return { ok: true, logged_in: true, hosts: [{ id: 1, cloud_id: `id-${label}`, label, via: [`jump-${label}`] }] };
}

function assertEmpty(index: HostIndex) {
	assert.equal(index.current, undefined);
	assert.equal(index.error, undefined);
	assert.equal(index.loading, false);
	assert.deepEqual(index.resolve("1"), []);
	assert.equal(index.find("id-old"), undefined);
	assert.equal(index.jumpHostFor("jump-old"), 0);
}

test("current failures retain the cache; sign-out clears it and ignores an outstanding success", async () => {
	const { index, requests } = fixture();
	const first = index.refresh(true);
	assert.equal(index.refresh(false), first);
	assert.equal(requests.length, 1);
	assert.equal(requests[0]!.sync, true);
	requests[0]!.resolve(hosts("old"));
	const cached = await first;
	assert.equal(cached?.rows[0]?.label, "old");
	assert.equal(index.jumpHostFor("jump-old"), 1);

	const failed = index.refresh();
	requests[1]!.resolve({ ok: false, error: "unavailable" });
	assert.equal(await failed, cached);
	assert.equal(index.error, "unavailable");
	const rejected = index.refresh();
	requests[2]!.reject(new Error("offline"));
	assert.equal(await rejected, cached);
	assert.equal(index.current, cached);
	assert.equal(index.error, "offline");

	const stale = index.refresh();
	assert.equal(index.loading, true);
	index.clear();
	assertEmpty(index);
	requests[3]!.resolve(hosts("old"));
	assert.equal(await stale, undefined);
	assertEmpty(index);
});

test("an old finally cannot release the next account's pending refresh", async () => {
	const { index, requests } = fixture();
	const stale = index.refresh();
	index.clear();
	const fresh = index.refresh(true);
	assert.notEqual(stale, fresh);
	assert.equal(requests.length, 2);
	requests[0]!.resolve(hosts("old"));
	assert.equal(await stale, undefined);
	assert.equal(index.loading, true);
	assert.equal(index.current, undefined);
	assert.equal(index.refresh(), fresh);
	assert.equal(requests.length, 2);
	requests[1]!.resolve(hosts("new"));
	assert.equal((await fresh)?.rows[0]?.label, "new");
	assert.equal(index.loading, false);
});

for (const outcome of ["success", "error response", "rejection"]) {
	test(`late ${outcome} cannot replace or return the new account's hosts`, async () => {
		const { index, requests } = fixture();
		const stale = index.refresh();
		index.clear();
		const fresh = index.refresh();
		requests[1]!.resolve(hosts("new"));
		const list = await fresh;
		if (outcome === "success") requests[0]!.resolve(hosts("old"));
		else if (outcome === "error response") requests[0]!.resolve({ ok: false, error: "stale" });
		else requests[0]!.reject(new Error("stale"));
		assert.equal(await stale, undefined);
		assert.equal(index.current, list);
		assert.equal(index.error, undefined);
		assert.equal(index.loading, false);
		assert.deepEqual(index.resolve("old"), []);
		assert.equal(index.find("id-old"), undefined);
		assert.equal(index.jumpHostFor("jump-old"), 0);
		assert.equal(index.resolve("1")[0]?.cloud_id, "id-new");
		assert.equal(index.find("id-new")?.label, "new");
		assert.equal(index.jumpHostFor("jump-new"), 1);
		assert.equal(requests.length, 2);
	});
}

test("repeated clears isolate all older requests without erasing a current failure", async () => {
	const { index, requests } = fixture();
	const first = index.refresh();
	index.clear();
	const second = index.refresh();
	index.clear();
	index.clear();
	const fresh = index.refresh();
	requests[1]!.reject(new Error("old failure"));
	assert.equal(await second, undefined);
	assert.equal(index.error, undefined);
	assert.equal(index.refresh(), fresh);
	assert.equal(requests.length, 3);
	requests[2]!.resolve({ ok: false, code: "current failure" });
	assert.equal(await fresh, undefined);
	requests[0]!.resolve(hosts("old"));
	assert.equal(await first, undefined);
	assert.equal(index.error, "current failure");
	assert.equal(index.current, undefined);
	assert.equal(index.loading, false);
});

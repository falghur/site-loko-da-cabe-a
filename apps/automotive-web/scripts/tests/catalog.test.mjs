import test from "node:test";
import assert from "node:assert/strict";
import { formatBrlFromCents, validInstagramLinks, vehiclePath, vehicleSpecs } from "../../src/features/catalog/presentation.ts";
import { priceInCents } from "../../src/features/catalog/vehicle.ts";

test("public presentation keeps zero values and skips unknown specifications", () => {
  assert.deepEqual(vehicleSpecs({ mileage: 0 }), [{ label: "Quilometragem", value: "0 km" }]);
  assert.match(formatBrlFromCents(priceInCents(11990000)), /119\.900,00/);
  assert.throws(() => priceInCents(0.25), RangeError);
  assert.equal(vehiclePath("sedan-urbano-demo-01"), "/veiculos/sedan-urbano-demo-01/");
});

test("Instagram only accepts HTTPS posts and reels on approved hosts", () => {
  // Synthetic values exercise URL parsing, without rendering or fetching external content.
  const post = { type: "instagram-post", url: "https://www.instagram.com/p/test-only/" };
  const reel = { type: "instagram-reel", url: "https://www.instagram.com/reel/test-only/" };
  assert.deepEqual(validInstagramLinks([
    post,
    reel,
    { ...reel, url: post.url },
    { ...post, url: "http://instagram.com/p/test-only/" },
    { ...post, url: "https://instagram.com.example.test/p/test-only/" },
    { ...post, url: "https://name@instagram.com/p/test-only/" },
    { ...post, url: "https://instagram.com/p/test-only/?tracking=abc" },
  ]), [post, reel]);
});

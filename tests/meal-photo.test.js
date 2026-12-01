const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

function mealPage({ search = "", updatedRows = [{ id: 1 }] } = {}) {
  const handlers = {};
  const uploads = [];
  const saves = [];
  const elements = {
    mealCamera: { files: [], value: "", addEventListener: (_, fn) => { handlers.camera = fn; } },
    mealPhoto: { files: [], value: "", addEventListener: (_, fn) => { handlers.library = fn; } },
    mealForm: { addEventListener: (_, fn) => { handlers.submit = fn; } },
    photoPreview: { style: {} },
    photoName: { textContent: "" },
    submitMealBtn: {},
    formStatus: { style: {} },
    foodName: { value: "Lunch" },
    mealType: { value: "Lunch" },
    glucoseBefore: { value: "" },
    glucoseAfter: { value: "" },
    mealNotes: { value: "" }
  };
  const client = {
    storage: { from: () => ({
      upload: async (name, file) => { uploads.push(file); return { error: null }; },
      getPublicUrl: () => ({ data: { publicUrl: "https://example.com/photo.jpg" } })
    }) },
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: null, error: { message: "n/a" } }) }) }),
      update: () => ({ eq: () => ({ select: async () => ({ data: updatedRows, error: null }) }) }),
      insert: (payload) => ({ select: async () => { saves.push(payload); return { error: null }; } })
    })
  };
  const context = {
    supabase: { createClient: () => client },
    document: {
      getElementById: (id) => elements[id],
      querySelectorAll: () => [],
      createElement: () => ({
        getContext: () => ({ drawImage: () => {} }),
        toBlob: (callback) => callback(null)
      })
    },
    createImageBitmap: async () => ({ width: 10, height: 10 }),
    window: { location: { search } },
    URL: { createObjectURL: (file) => `blob:${file.name}`, revokeObjectURL: () => {} },
    URLSearchParams, setTimeout: () => {}, console
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../meal.js"), "utf8"), context);
  return { elements, handlers, uploads, saves };
}

test("camera and library inputs offer their respective sources", () => {
  const html = fs.readFileSync(path.join(__dirname, "../meal.html"), "utf8");
  assert.match(html, /id="mealCamera"[^>]*accept="image\/\*"[^>]*capture="environment"/);
  assert.match(html, /id="mealPhoto"[^>]*accept="image\/\*"/);
});

test("the most recently selected photo is previewed and uploaded, even after cancellation", async () => {
  const { elements, handlers, uploads, saves } = mealPage();
  const camera = { name: "camera.jpg", type: "image/jpeg" };
  const library = { name: "library.jpg", type: "image/jpeg" };
  handlers.camera({ target: { files: [camera] } });
  handlers.library({ target: { files: [library] } });
  handlers.camera({ target: { files: [] } });
  assert.equal(elements.photoName.textContent, "library.jpg");
  assert.equal(elements.photoPreview.src, "blob:library.jpg");
  await handlers.submit({ preventDefault: () => {} });
  assert.equal(uploads[0], library);
  assert.equal(saves[0].photo_url, "https://example.com/photo.jpg");
});

test("a camera photo can replace a library photo", async () => {
  const { handlers, uploads } = mealPage();
  const camera = { name: "camera.jpg", type: "image/jpeg" };
  handlers.library({ target: { files: [{ name: "library.jpg" }] } });
  handlers.camera({ target: { files: [camera] } });
  await handlers.submit({ preventDefault: () => {} });
  assert.equal(uploads[0], camera);
});

test("editing a meal that the database refuses to update reports an error", async () => {
  const { elements, handlers } = mealPage({ search: "?edit=7", updatedRows: [] });
  await handlers.submit({ preventDefault: () => {} });
  assert.match(elements.formStatus.textContent, /could not be updated/);
  assert.equal(elements.submitMealBtn.disabled, false);
});

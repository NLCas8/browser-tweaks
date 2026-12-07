// A fake of the few extension APIs the code uses, so it can run in a plain
// page. Tests read and change `stub` to see what the code did.

const stub = {
  saved: {}, // what chrome.storage.sync holds
  local: {}, // what chrome.storage.local holds
  setCalls: [],
  clickListeners: [],
  optionsOpened: 0,
};

Object.defineProperty(window, "chrome", {
  configurable: true,
  writable: true,
  value: {
    storage: {
      local: {
        get: async (key) => ({ [key]: stub.local[key] }),
        set: async (items) => Object.assign(stub.local, items),
      },
      sync: {
        get: async (key) => ({ [key]: stub.saved[key] }),
        set: async (items) => {
          stub.setCalls.push(items);
          Object.assign(stub.saved, items);
        },
      },
    },
    action: {
      onClicked: { addListener: (fn) => stub.clickListeners.push(fn) },
    },
    runtime: {
      openOptionsPage: () => stub.optionsOpened++,
    },
  },
});

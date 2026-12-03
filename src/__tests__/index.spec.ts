/**
 * @license
 * Copyright 2026 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { WidgetTracker } from '@jupyterlab/apputils/lib/widgettracker';
import { PromiseDelegate } from '@lumino/coreutils';
import { Signal } from '@lumino/signaling';
import { Widget } from '@lumino/widgets';
import plugin from '../index';
import { GCS_PLUGIN_TITLE } from '../utils/const';

jest.mock('@jupyterlab/apputils', () => ({
  Dialog: { okButton: jest.fn() },
  IThemeManager: {},
  showDialog: jest.fn()
}));
jest.mock('@jupyterlab/filebrowser', () => ({
  IDefaultFileBrowser: {},
  IFileBrowserFactory: {}
}));
jest.mock('@jupyterlab/docmanager', () => ({ IDocumentManager: {} }));
jest.mock('../gcs/gcsDrive', () => ({
  GCSDrive: jest.fn().mockImplementation(() => ({
    name: 'gs',
    selected_panel: null,
    setBrowserWidget: jest.fn()
  }))
}));
jest.mock('../gcs/gcsBrowserWidget', () => {
  const { Widget } = jest.requireActual('@lumino/widgets');
  return {
    GcsBrowserWidget: jest.fn().mockImplementation((drive, browser) => {
      const widget = new Widget();
      (widget as any).browser = browser;
      return widget;
    })
  };
});
jest.mock('../handler', () => ({
  requestAPI: jest.fn().mockResolvedValue({})
}));
jest.mock('../utils/icon', () => ({ iconStorage: {}, iconStorageDark: {} }));
jest.mock('../utils/loggingService', () => ({
  CloudStorageLoggingService: { log: jest.fn() },
  LOG_LEVEL: { INFO: 20 }
}));

/**
 * File browser stand-in. Nothing in it moves DOM focus, like focus() in a page
 * that is not focused (for example a background tab).
 */
class FakeBrowser extends Widget {
  constructor(id: string) {
    super();
    this.id = id;
  }
  showFileFilter = false;
  model = { restored: Promise.resolve() };
}

const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));

describe('gcs-jupyter-plugin activation', () => {
  let tracker: WidgetTracker<FakeBrowser>;
  let defaultBrowser: FakeBrowser;
  let restored: PromiseDelegate<void>;
  let gcsDrive: any;
  let sideBar: { currentChanged: Signal<any, any> };

  beforeEach(async () => {
    tracker = new WidgetTracker<FakeBrowser>({ namespace: 'filebrowser' });
    defaultBrowser = new FakeBrowser('filebrowser');
    restored = new PromiseDelegate<void>();
    defaultBrowser.model = { restored: restored.promise };
    await tracker.add(defaultBrowser);
    sideBar = { currentChanged: new Signal<any, any>({}) };

    const factory = {
      tracker,
      createFileBrowser: jest.fn(() => {
        const gcsBrowser = new FakeBrowser('gcsBrowser');
        void tracker.add(gcsBrowser);
        return gcsBrowser;
      })
    };
    const app = {
      shell: { add: jest.fn(), _leftHandler: { _sideBar: sideBar } },
      restored: Promise.resolve()
    };
    const themeManager = {
      theme: null,
      isLight: () => true,
      themeChanged: new Signal<any, any>({})
    };
    const documentManager = {
      services: { contents: { addDrive: jest.fn() } }
    };

    await plugin.activate(
      app as any,
      factory,
      themeManager,
      documentManager,
      defaultBrowser
    );
    gcsDrive = documentManager.services.contents.addDrive.mock.calls[0][0];
  });

  afterEach(() => {
    tracker.dispose();
  });

  it('makes the default browser current once it is restored', async () => {
    // Adding the Cloud Storage browser while nothing has focus makes it the
    // current file browser, so the launcher would create notebooks in gs:.
    expect(tracker.currentWidget?.id).toBe('gcsBrowser');

    restored.resolve();
    await flushPromises();

    expect(tracker.currentWidget?.id).toBe('filebrowser');
  });

  it('follows the panel shown in the left sidebar', async () => {
    restored.resolve();
    await flushPromises();

    sideBar.currentChanged.emit({
      currentTitle: { caption: GCS_PLUGIN_TITLE }
    });
    expect(tracker.currentWidget?.id).toBe('gcsBrowser');
    expect(gcsDrive.selected_panel).toBe(GCS_PLUGIN_TITLE);

    sideBar.currentChanged.emit({ currentTitle: { caption: 'File Browser' } });
    expect(tracker.currentWidget?.id).toBe('filebrowser');
    expect(gcsDrive.selected_panel).toBe('File Browser');
  });

  it('uses the local file system when the left sidebar is collapsed', async () => {
    restored.resolve();
    await flushPromises();
    const consoleError = jest.spyOn(console, 'error').mockImplementation();

    sideBar.currentChanged.emit({
      currentTitle: { caption: GCS_PLUGIN_TITLE }
    });
    sideBar.currentChanged.emit({ currentTitle: null });

    expect(consoleError).not.toHaveBeenCalled();
    expect(tracker.currentWidget?.id).toBe('filebrowser');
    expect(gcsDrive.selected_panel).toBeNull();
    consoleError.mockRestore();
  });

  it('leaves an open file filter open when the sidebar panel changes', async () => {
    restored.resolve();
    await flushPromises();
    defaultBrowser.showFileFilter = true;

    sideBar.currentChanged.emit({
      currentTitle: { caption: GCS_PLUGIN_TITLE }
    });
    sideBar.currentChanged.emit({ currentTitle: { caption: 'File Browser' } });

    expect(defaultBrowser.showFileFilter).toBe(true);
    expect(tracker.currentWidget?.id).toBe('filebrowser');
  });
});

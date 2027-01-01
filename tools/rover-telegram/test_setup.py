import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('bot_setup', Path(__file__).with_name('setup.py'))
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)


class Check(unittest.TestCase):
    def test_public_fields_only(self):
        raw = dict(is_bot=True, id=12345, username='examplebot', first_name='Ignored', extra='hidden')
        account = helper.identity('12345:fake', lambda *a: raw)
        with tempfile.TemporaryDirectory() as folder:
            p = Path(folder) / 'out' / 'bot.json'
            helper.publish(account, p)
            self.assertEqual(json.loads(p.read_text()), {'username': 'examplebot', 'id': 12345})
        with self.assertRaises(helper.SetupError):
            helper.identity('77777:fake', lambda *a: raw)

    def test_menu_is_separate_confirmed_and_idempotent(self):
        account = dict(id=12345, username='examplebot')
        menu = {}
        edits = []

        def send(_key, method, **params):
            if method == 'getChatMenuButton':
                return dict(menu)
            self.assertEqual(method, 'setChatMenuButton')
            menu.update(params['menu_button'])
            edits.append(method)
            return True

        with self.assertRaises(helper.SetupError):
            helper.install('fake', account, send, lambda _: 'no')
        self.assertEqual(edits, [])
        helper.install('fake', account, send, lambda _: 'Play')
        helper.install('fake', account, send, lambda _: self.fail())
        self.assertEqual(menu['web_app']['url'], helper.URL)
        self.assertEqual(len(edits), 1)


if __name__ == '__main__':
    unittest.main()

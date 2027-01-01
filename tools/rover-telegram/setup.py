"""Configure a Rover Rally bot without persisting a Bot API token."""
import argparse
import getpass
import http.client
import json
from pathlib import Path
import re
import ssl
import sys
import tempfile
import warnings

URL = 'https://veyra-lang.github.io/veyra/games/rover-rally/?mini=telegram'
OUT = Path(__file__).resolve().parents[2] / '.tmp/rover-telegram/bot.json'


class SetupError(Exception):
    """Messages with no Bot API response bodies, headers, URLs or credentials."""


def read_key():
    if not sys.stdin.isatty() or not sys.stderr.isatty():
        raise SetupError('Запустите команду в интерактивном терминале.')
    with warnings.catch_warnings():
        warnings.simplefilter('error', getpass.GetPassWarning)
        key = getpass.getpass('Bot token от @BotFather (ввод скрыт): ').strip()
    if not re.fullmatch(r'[1-9][0-9]{3,15}:[A-Za-z0-9_-]{24,120}', key):
        raise SetupError('Проверьте формат токена из @BotFather.')
    return key


def telegram(key, method, **params):
    # No third-party clients, proxy configuration, redirect following or logging.
    connection = http.client.HTTPSConnection(
        'api.telegram.org', timeout=18, context=ssl.create_default_context()
    )
    try:
        connection.request('POST', '/bot' + key + '/' + method,
                           body=json.dumps(params).encode(),
                           headers={'Content-Type': 'application/json'})
        reply = connection.getresponse()
        if reply.status != 200:
            raise SetupError('Telegram не принял запрос (HTTP %d).' % reply.status)
        value = json.loads(reply.read(65537))
        if value.get('ok') is not True:
            raise SetupError('Telegram отклонил запрос.')
        return value['result']
    finally:
        connection.close()


def identity(key, send=telegram):
    bot = send(key, 'getMe')
    username = bot.get('username', '')
    if not (bot.get('is_bot') is True
            and type(bot.get('id')) is int and str(bot['id']) == key.split(':', 1)[0]
            and re.fullmatch(r'[A-Za-z0-9_]{4,32}', username)):
        raise SetupError('Не удалось подтвердить публичные данные бота.')
    return {'id': bot['id'], 'username': username}


def publish(ref, out):
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode='w', dir=out.parent, delete=False) as dest:
        json.dump(ref, dest, ensure_ascii=True)
        dest.write('\n')
    Path(dest.name).replace(out)


def install(key, account, send=telegram, confirm=input):
    menu = {'type': 'web_app', 'text': 'Play', 'web_app': {'url': URL}}
    if send(key, 'getChatMenuButton') == menu:
        return
    print('Заменить стандартную кнопку в чатах @' + account['username'] + ' на Play?')
    print(URL)
    if confirm('Для включения введите Play: ').strip() != 'Play':
        raise SetupError('Меню не изменено.')
    if send(key, 'setChatMenuButton', menu_button=menu) is not True:
        raise SetupError('Telegram не подтвердил изменение меню.')
    if send(key, 'getChatMenuButton') != menu:
        raise SetupError('Меню не удалось проверить.')


def main():
    parser = argparse.ArgumentParser(description='Проверка бота через Telegram Bot API')
    parser.add_argument('--menu', action='store_true', help='Включить кнопку Play после публикации')
    args = parser.parse_args()
    key = read_key()
    account = identity(key)
    print('Подтверждён @%s, ID %s.' % (account['username'], account['id']))
    if args.menu:
        if not OUT.is_file() or json.loads(OUT.read_text()) != account:
            raise SetupError('Проверьте бота командой без --menu.')
        install(key, account)
        print('Кнопка Play проверена.')
    else:
        publish(account, OUT)
        print('Локально записаны только публичные ID и имя бота. Кнопки не изменены.')


if __name__ == '__main__':
    try:
        main()
    except SetupError as err:
        sys.exit(str(err))
    except (KeyboardInterrupt, EOFError):
        sys.exit('Отменено.')
    except Exception:
        sys.exit('Не удалось проверить бота. Проверьте подключение и доступ к Telegram.')

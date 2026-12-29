"""Static prompts shared by the comparison and the optional Qwen3 host."""
from questions import OPTIONS, LENGTHS, OFFSETS, tokenize
import json
from pathlib import Path

SYSTEM = """Read a question in English about one table. Each order has a city (Austin, Bristol, Kyoto, Porto), channel (web, app, store), status (paid, cancelled, refunded), amount, minutes to delivery, and items purchased.
Return six letters separated by spaces, one letter per line of the following key. Use A for an unspecified filter, grouping or sort. Revenue means sum amount, including all statuses unless filtered. Average check means avg amount. Use skip if the requested fields are absent. Do not invent dates, users, comparisons or columns."""
TITLES=["metric", "group by", "city filter","channel filter","status filter","order of groups"]
for title,terms in zip(TITLES,OPTIONS):
    SYSTEM+="\n"+title+" = "+", ".join(chr(65+i)+" "+name for i,name in enumerate(terms))
SYSTEM+="""
Worked examples
How many paid orders in Bristol? = B A C A B A
Mean amount of website orders by city = D B A B A A
Which channel has the highest total revenue? = C C A A A D
Number of items across Porto orders for each status, highest total first = K D E A A B
Shortest delivery in the store = J A A D A A
What were the delivery fees yesterday? = A A A A A A
Average delivery time for refunds by city, two lowest = H B A A D H
Revenue from Kyoto app orders = C A D C A A
What was the highest number of items? = M A A A A A"""
SQL_SYSTEM="""Translate the English request into one SQLite SELECT statement. Return SQL only, without formatting. If the schema cannot answer the request, reply SKIP. Table:
orders(city TEXT, channel TEXT, status TEXT, amount INTEGER, minutes INTEGER, items INTEGER).
One row per order. Cities: 'Austin', 'Bristol', 'Kyoto', 'Porto'. Channel: 'web', 'app', 'store'. Status: 'paid', 'cancelled', 'refunded'. The amount is the order value. Minutes are delivery time. Items are the number of items in the order. Include all statuses unless specified. Revenue means SUM(amount). Use COUNT(*) for order count. Return only the aggregate, or group key then aggregate. For a ranking, break ties by group key ascending. For unordered results the row order does not matter.
Examples:
How many paid orders in Bristol?
SELECT COUNT(*) FROM orders WHERE city='Bristol' AND status='paid'
Mean amount of website orders by city
SELECT city, AVG(amount) FROM orders WHERE channel='web' GROUP BY city
Which channel has the highest total revenue?
SELECT channel, SUM(amount) FROM orders GROUP BY channel ORDER BY 2 DESC, 1 LIMIT 1
Number of items across Porto orders for each status, highest total first
SELECT status, SUM(items) FROM orders WHERE city='Porto' GROUP BY status ORDER BY 2 DESC, 1
Shortest delivery in the store
SELECT MIN(minutes) FROM orders WHERE channel='store'
What were the delivery fees yesterday?
SKIP
Average delivery time for refunds by city, two lowest
SELECT city, AVG(minutes) FROM orders WHERE status='refunded' GROUP BY city ORDER BY 2 ASC, 1 LIMIT 2
Revenue from Kyoto app orders
SELECT SUM(amount) FROM orders WHERE city='Kyoto' AND channel='app'
What was the highest number of items?
SELECT MAX(items) FROM orders"""

def chat(model,text,sql=False):
    pre=SQL_SYSTEM if sql else SYSTEM
    chat="<|im_start|>system\n"+pre+"<|im_end|>\n<|im_start|>user\n"+text+"<|im_end|>\n<|im_start|>assistant\n"
    if model=='Qwen3-0.6B':chat+='<think>\n\n</think>\n\n'
    return chat+("" if sql else "Answer:")

def tokenizer(path):
    from tokenizers import Tokenizer
    tok=Tokenizer.from_file(str(path/'tokenizer.json'))
    return tok if hasattr(tok,"encode") else tok.compile()

def encode(tok,text):
    return tok.encode(text,add_special_tokens=False).ids

def questions(path):
    values=json.loads(Path(path).read_text())
    for item in values:
        plan=item['plan']
        assert len(plan)==6 and all(type(v)==int and 0<=v<limit for v,limit in zip(plan,LENGTHS))
        assert plan[0] or not any(plan)
        assert plan[1] or not plan[5]
        assert item.get('lang', 'en') == 'en'
    assert len(set(q['question'] for q in values))==len(values)
    return values

def native_encoder(path,root=None):
    info=json.loads((path/'ledger.json').read_text())
    if info['kind']=='Qwen3-0.6B-Ledger':
        return lambda text:[id_ for w in tokenize(text) for id_ in info['pieces'].get(w,[1])]+[2]
    if info['kind']=='Ledger':
        lexicon={w:k+3+sum(LENGTHS) for k,w in enumerate(info['words'])}
        return lambda text:[lexicon.get(w,1) for w in tokenize(text)]+[2]
    tok=tokenizer(root/info['kind'])
    return lambda text:encode(tok,chat(info['kind'],text))

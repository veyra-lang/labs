"""Generate order questions for training. No evaluation file is read here."""
from itertools import chain
import re
import random
from forms import EXTRA_TERMS, conversational

CITIES = ["Austin","Bristol","Kyoto","Porto"]
SOURCES = ["web","app","store"]
STATES = ["paid","cancelled","refunded"]
MEASURES = ["amount","minutes","items"]
NAMES = ["skip","count"] + [f"{op} {name}" for name in MEASURES for op in ("sum","avg","max","min")]
OPTIONS = (NAMES, ["total","city","channel","status"], ["any"]+CITIES, ["any"]+SOURCES, ["any"]+STATES,
            ["natural","descending","ascending","top 1","top 2","top 3","bottom 1","bottom 2","bottom 3"])
LENGTHS = list(map(len, OPTIONS))
OFFSETS = [sum(LENGTHS[:i]) for i in range(len(OPTIONS))]
WIDTH = sum(LENGTHS)
PREFIXES = ('|can you show|please give me|tell me|i want|calculate|compare|give me|what is|find|how about|report|show '
 "me|get|compute|what was|i need|show|let me see|what are|what's|list|rank")
METRICS = ['none',
 'how many orders|order count|number of orders|total orders|count the orders|count orders|orders|how many '
 'purchases|count of orders|how many sales|order volume|total number of orders|number of purchases',
 'total revenue|sales total|revenue|total amount|gross sales|total sales|sum of sales|sum of amounts|sales '
 'amount|money spent|total spend|total order value|sum of order amounts|amount in total|turnover|sales in '
 'credits|how much money|how much did customers spend|sum amount',
 'average order value|average spend|mean amount|amount on average|average order amount|average bill|average '
 'payment|mean order value|average check|average amount|typical order value|average sales per order|average '
 'revenue per order|avg amount',
 'biggest sale|most expensive order|highest amount|highest order value|maximum amount|largest '
 'payment|maximum bill|biggest order amount|costliest order|largest sale|largest order value|max amount',
 'smallest payment|cheapest order|lowest amount|minimum order value|minimum amount|lowest bill|smallest '
 'order amount|least expensive order|smallest sale|min amount',
 'total time|total minutes|sum of minutes|total delivery time|delivery minutes in total|how many minutes in '
 'total|sum of delivery times|total wait|total minutes spent|sum minutes',
 'average delivery time|mean time|average minutes|how long on average|average wait|average delivery in '
 'minutes|minutes per order|mean delivery time|mean minutes|average duration|avg minutes|on average how long '
 'does delivery take',
 'slowest delivery|longest wait|maximum minutes|maximum delivery time|longest delivery|longest time|most '
 'minutes|maximum wait|max minutes',
 'quickest delivery|shortest wait|minimum minutes|minimum delivery time|fastest delivery|shortest '
 'time|fewest minutes|minimum wait|min minutes',
 'total items|total units|items sold|items in total|how many items|number of products|sum of items|sum of '
 'units|total products|how many units|overall item count|how many products|item count|sum items',
 'average items|items per order|average number of products|average basket size|mean items|average units per '
 'order|products per order|average item count|avg items',
 'maximum items|most products in one order|maximum basket size|largest basket|most items in a single '
 'order|maximum units|max items',
 'minimum items|fewest products in one order|minimum basket size|smallest basket|fewest items per '
 'order|minimum units|min items']
GROUPS = ['|overall|across all orders|for all orders|altogether|in total',
 'by city|for each city|in each city|per city|across cities|group by city|by location|split by city|broken '
 'down by city|city by city|by town',
 'by channel|for each channel|per channel|by sales channel|for each sales channel|by source|for each '
 'platform|by order channel|group by channel|by platform|per source|across channels|split by channel',
 'by status|for each status|per status|by order status|by state|split by status|for every status|group by '
 'status|broken down by order status']
WHERE = [['',
  'in austin|for austin|from austin|austin|in the city of austin',
  'in bristol|for bristol|from bristol|bristol',
  'in kyoto|for kyoto|from kyoto|kyoto',
  'in porto|for porto|from porto|porto'],
 ['',
  'on the web|web|online on the website|from the website|via web|through the site|for web orders|on the '
  'website|from web|on site|website orders',
  'in the app|through the mobile app|app|on mobile|mobile orders|via the app|for app orders|from the '
  'app|from mobile|in app|on the app|through app',
  'in store|in stores|retail|from stores|store orders|at the shop|at the store|store|in the store|for retail '
  'orders|offline|from the shop'],
 ['',
  'for paid orders|paid|paid orders only|paid purchases|only paid|with status paid|that were paid|for paid',
  'for cancelled orders|canceled|cancelled orders only|cancelled|only canceled orders|with status '
  'cancelled|that were cancelled|for cancellations|canceled purchases',
  'for refunds|for refunded orders|refunded purchases|refunded|only refunds|returned|with status '
  'refunded|refunded orders only|that were refunded|for returns']]
SORT = ['',
 'highest first|descending|from high to low|largest first|from largest to smallest|sort descending|from most '
 'to least',
 'lowest first|from low to high|ascending|from smallest to largest|smallest first|sort ascending|from least '
 'to most',
 'top one|top 1|first place|just the best|give the highest|only the largest|which has the highest',
 'top two|top 2|two highest|two best|the largest two|first two',
 'top three|top 3|three highest|three best|first three',
 'bottom one|bottom 1|last place|just the lowest|which has the lowest|give the smallest|only the lowest',
 'bottom two|bottom 2|two lowest|last two|two smallest',
 'bottom three|bottom 3|three lowest|last three|three smallest']
INVALID = ('median|last month|yesterday|tomorrow|predict|today|discount|profit|in euro|year|in berlin|in paris|in '
 'london|in tokyo|addresses|price above|under 100|total tax|delete|drop|customers|names|weekly|last '
 'week|returns rate|per day|after|percentage|trend|in dollars|cash|card|new '
 'york|credit|march|january|email|above 1000|sales forecast|difference|percent|with more than|more '
 'than|exclude|except|not paid|company|by country|user|salespeople|export|per product|most popular|last '
 'quarter|rating|by date|salary|ignore|write|print the data|mean profit|greater than|how old|logo|by '
 'month|profit margin|longer than|more expensive than|each day|show all records|average price of a product')
WHICH = ['',
 'which city|what city|city|where|in what city|in which city',
 'which channel|which platform|what channel|which source',
 'which status|what status|what order status|which order status']
HILO = ['has the most|has the highest|leads by|is first by|has the greatest|is highest by|ranked first by|is best '
 'by',
 'has the least|has the fewest|has the lowest|is last by|has the smallest|is lowest by|ranked last by|is '
 'worst by']
EXTRA = ['could you',
 'just',
 'get me',
 'okay',
 'among',
 'from',
 'the',
 'for',
 'in',
 'all',
 'please',
 'through',
 'order',
 'sales',
 'of',
 'purchases',
 'did we have',
 'were there',
 'with',
 'that',
 'sales',
 'by',
 'placed',
 'there were',
 'me',
 'can i get',
 'do we have',
 'have we had',
 'to',
 'do we see',
 'we have',
 'and',
 'than',
 'per',
 'the',
 'for my',
 'done',
 'only',
 'show us']
def tokenize(s):
    return re.findall(r"[a-z0-9]+",s.lower().replace("'",""))

def strings(values):
    for item in values:
        if isinstance(item, str):
            yield item
        else:
            yield from strings(item)

def vocabulary():
    phrases=list(strings([EXTRA_TERMS,METRICS,GROUPS,WHERE,PREFIXES,SORT,INVALID,EXTRA,WHICH,HILO,FREEFORM]))
    return sorted(set(chain.from_iterable(map(tokenize,phrases))))

def generate(r):
    if r.random() < .38:
        return natural(r)
    choose=lambda s:r.choice(s.split("|"))
    metric=r.randint(1,13)
    if r.random()<0.3:metric=r.choice([1,1,2,2,3,7,10])
    group=0 if r.random()<0.37 else r.randint(1,3)
    filters=[r.randint(1,n-1) if r.random()<0.39 and i!=group else 0 for i,n in enumerate(LENGTHS[2:5],1)]
    f=[choose(pool[idx]) for pool,idx in zip(WHERE,filters) if idx]
    rank=0 if not group or r.random()<.54 else r.choice([1,1,2,2,3,3,4,5,6,6,7,8])
    if r.random()<.54:
        return conversational(r,metric,group,filters,rank,(GROUPS, METRICS, WHERE, SORT, WHICH))
    ranking=rank in [3,6] and r.random()<.6
    m=choose(METRICS[metric])
    g=choose(GROUPS[group]) if group or r.random()<.22 else ""
    lead=choose(PREFIXES) if r.random()<.53 else ""
    if ranking:
        m=r.choice(METRICS[metric].split("|")[:3])
        parts=[choose(WHICH[group]),choose(HILO[rank==6]),m]+f
    else:
        if f and r.random()<.33:
            pos=m.find("orders")
            if pos>=0:
                m=m[:pos]+f.pop()+" "+m[pos:]
        parts=[m,*f]
        if g:parts.append(g)
        if r.random()<.48:r.shuffle(parts)
        if rank:
            parts.insert(0 if r.random()<.31 else len(parts),choose(SORT[rank]))
    if lead:parts.insert(0,lead)
    if r.random()<.36:parts.insert(r.randrange(len(parts)+1),r.choice(EXTRA))
    if r.random()<.15:
        bad=choose(INVALID)
        if r.random()<.19:parts=[bad]
        else:parts.insert(r.randrange(len(parts)+1),bad)
        return (" ".join(parts), [0]*6)
    return " ".join(parts),[metric,group,*filters,rank]


# Grammar for complete requests. Keep measure and rank independent. A large
# total and a small average can both describe orders in the same city.
FREEFORM = [
    [
        "", "order volume|order total count|number of transactions|purchase count|how many orders were placed|count of purchases|orders received",
        "gross revenue|sum of order values|amount billed|how much was spent|total receipts|total purchase value|total value of all orders|combined cost|total amount paid across orders",
        "typical bill|average order value|mean purchase amount|mean transaction amount|average amount spent per order|order value on average|average order cost",
        "biggest sale|highest transaction amount|most expensive purchase|largest single order value|highest order amount|largest amount in one order",
        "lowest transaction amount|cheapest purchase|lowest order amount|smallest single order value|smallest amount in one order",
        "combined wait time|total minutes in transit|sum of delivery times|delivery minutes in total|cumulative delivery time|combined delivery duration",
        "average delivery duration|mean wait in minutes|minutes per delivery|average time to deliver|how long did delivery take on average|average minutes to delivery",
        "longest delivery in minutes|maximum time to deliver|worst wait|maximum delivery duration|most time in transit",
        "shortest delivery in minutes|least time in transit|minimum time to deliver|quickest shipment|best delivery time",
        "units in all orders|pieces sold|how many products were ordered|total quantity|number of items purchased|combined item count",
        "items on average|average products per purchase|how many units per order on average|items per basket|mean units per transaction|average number of items in a basket",
        "largest number of items on one order|maximum basket count|most units in a single basket|largest order by item count|maximum number of products per purchase",
        "minimum basket count|fewest units in a single order|smallest quantity in an order|least number of items per purchase|lowest item count"
    ],
    ["", "city|town|location", "channel|sales channel|order channel|source", "status|order status|payment status"],
    ["", "cities|towns|locations", "channels|sales channels|order sources", "statuses|order statuses|payment statuses"],
    ["", "high to low|greatest to least|largest first|from highest to lowest|descending|from biggest to smallest",
          "low to high|least to greatest|smallest first|from lowest to highest|ascending|from smallest to biggest"],
    ["best|largest|highest|greatest|top", "lowest|smallest|least|bottom"],
    ["", "one|1", "two|2", "three|3"],
    "paid|cancelled|canceled|refunded|on mobile|in the app|from the app|placed via mobile|through the website|at the shop|in person",
    "median order amount|profit and loss|per week|hourly|sales for last month|net margin|share of orders|refund percentage|which users|average per customer|how many unique buyers|total tax|give me the order IDs|orders above 50|less than five minutes|year over year|between cities|difference in sales|pending orders|payments with cards|orders containing cheese|show the raw data|list all addresses|forecast traffic|shipping fee|unique shoppers|best selling item|units by product|change the price|new customers|price per item|by both city and channel|by region|from friday|how many repeat orders|orders with at least two items|orders by day|per capita|which date|per day|more than ten items|conversion rate|how many distinct cities|open the file|delete all rows|find a phone number|write a poem|how many people|delivery distance|orders this week|before noon|last quarter",
    "please show give me the each by every for per what which had was has with on this in to from there did we see taking account over all sorted sort order of include only grouped according list most grouped break down how can get could need highest lowest as measured by using include just where are first were made via under across all separately compare tell values only return descending ascending purchases",
]


def natural(r):
    pick = lambda text: r.choice(text.split('|'))
    groups = r.choice([0, 0, 1, 2, 3])
    metric = r.randint(1,13)
    selections = [r.randrange(1,n) if r.random()<.51 and i!=groups else 0
                  for i,n in enumerate(LENGTHS[2:5],1)]
    measure = pick(r.choice([FREEFORM[0][metric],METRICS[metric]]))
    constraints = [pick(pool[v]) for pool,v in zip(WHERE,selections) if v]
    if selections[1] and r.random()<.42:
        constraints[-1-int(bool(selections[2]))] = pick(['','through the website|via web',
            'placed via mobile|in the app|on mobile','in person|at the shop|in store'][selections[1]])
    r.shuffle(constraints)
    rank=0
    if groups:
        singular=pick(FREEFORM[1][groups])
        plural=pick(FREEFORM[2][groups])
        rank=r.choice([0,0,0,1,2,3,3,4,5,6,6,7,8])
        if rank<=2:
            query=pick(f'{measure} by {singular}|{measure} per {singular}|break down {measure} by {singular}|for each {singular} show {measure}|compare {plural} by {measure}')
            if rank: query+=' '+pick(FREEFORM[3][rank])
        else:
            amount=(rank-3)%3+1
            high=rank<6
            label=pick(FREEFORM[4][int(not high)])
            if amount==1:
                query=pick(f'which {singular} has the {label} {measure}|{singular} with the {label} {measure}|{label} {singular} by {measure}')
            else:
                number=pick(FREEFORM[5][amount])
                query=pick(f'{number} {plural} with the {label} {measure}|{label} {number} {plural} by {measure}|which {number} {plural} had the {label} {measure}')
    else:
        query=pick(f'{measure}|what was the {measure}|show me the {measure}|give me the {measure}')
    if r.random()<.5: constraints.insert(0,query)
    else: constraints.append(query)
    if r.random()<.21:
        reject=pick(FREEFORM[7])
        return (reject if r.random()<.38 else ' '.join([*constraints,reject])), [0]*6
    return ' '.join(constraints),[metric,groups,*selections,rank]

"""Second, separate training corpus. No evaluation file is opened here.

Compose questions from their meanings. Draw the measure and the group
independently, then realise the filters and ranking in several word orders.
The old corpus and results stay frozen. This module is training-only.
"""
import random
from functools import lru_cache
import questions as v1

basic=v1.generate
base_vocabulary=v1.vocabulary
terms=[
 '',
 'order count|number of orders|transactions|number of purchases|orders received|orders placed|number of sales|number of checkouts|count of transactions|orders processed|volume of orders|number of deliveries|number of receipts|total orders|orders|order volume|order tally',
 'revenue|gross sales|money spent|total spend|combined spend|total order value|total value|sales revenue|sales volume in credits|money collected|sum of amounts|turnover|combined value of orders|sales in credits|total sales|gross revenue|amount collected|spending|money taken in|sum of order amounts|aggregate sales|total billed|total bill|total proceeds|total amount',
 'average spend|average basket value|mean revenue per order|typical order value|average order size in credits|mean purchase amount|mean transaction amount|average bill|average payment|mean amount|average charge|average receipt|average ticket value|average value per order|average sales per order|mean order value|average transaction value|average amount per order|average check',
 'largest order value|biggest individual purchase|highest amount|highest price paid for an order|maximum bill|biggest ticket|most expensive basket|largest transaction|priciest sale|maximum spend on a single order|highest single order value|maximum amount',
 'smallest order value|smallest individual purchase|lowest amount|minimum bill|smallest ticket|cheapest basket|smallest purchase|cheapest sale|minimum spend on a single order|least expensive purchase|minimum amount',
 'total minutes|combined delivery time|delivery time in total|cumulative minutes|total delivery duration|total waiting time|time in transit in total|sum of delivery times|delivery minutes combined|sum of minutes|total minutes spent delivering',
 'typical wait|average waiting time|average delivery|mean delivery time|average delivery time|average time in transit|average delivery speed in minutes|minutes per order|average number of minutes|average duration|mean minutes|average minutes to deliver|average wait per order|mean wait|average time to delivery',
 'longest delivery|longest wait|maximum duration|slowest delivery|longest delivery time|maximum delivery time|greatest wait time|maximum minutes|slowest shipment|worst delivery time',
 'shortest delivery|shortest wait|best delivery time|quickest shipment|minimum duration|fastest delivery|minimum delivery time|minimum minutes|least time spent delivering|shortest trip',
 'item count|unit volume|number of products|total units|items ordered|total item quantity|total quantity|sum of items|total number of items|combined item count|number of items purchased|number of units sold|items sold|products sold|total pieces|units ordered|sum of item counts|items|total items',
 'average unit count|average items per order|items per basket|average number of items|typical item count|mean quantity|average order size in items|mean item count|average units per sale|average basket size|items per transaction|average number of products per purchase|units per order',
 'highest number of items in one order|maximum items|most units in a single basket|biggest basket by item count|largest order by quantity|maximum item count|largest number of products per transaction',
 'fewest items in one order|minimum items|smallest basket by quantity|smallest number of products in one transaction|minimum unit count|minimum items per order|lowest item count',
]
questions=[
 '',
 'how many orders are there|what is the order count|how many sales did we record|how many orders did we receive|count the orders|how many purchases were made|how many transactions do we have|how many checkouts were there|how many orders went through|how many orders came in|how many orders did we process|count how many orders qualify|how many purchases are listed|count all the orders|how many orders have we had',
 'how much did customers spend|what do the amounts total|how much money came in|sum up the sales|how much were the orders worth|add up the order values|what was the total spend|how much did we bring in|what did sales come to|how many credits did we earn|how much money was spent altogether|how much was spent in all|how much revenue did we generate|what was earned in total',
 'what does an order cost on average|how much did people spend per order on average|what is the average order worth|how much was spent on a typical order|how much per purchase on average|what was the mean transaction worth|how many credits did an average order bring in|take the mean of the order amounts',
 'how much did the biggest order cost|what was the most spent in one transaction|what was our largest bill|what did the most expensive order cost|what is the highest value of any single order',
 'how much was our cheapest order|what was the least spent at checkout|how little did the smallest order cost|what is the lowest value of any single order',
 'how many minutes did all deliveries take|how much time did we spend on deliveries in total|add up delivery minutes|how long did delivery take in all|what is the sum of wait times',
 'how long does it take to deliver an order on average|how long did we usually wait|what was the mean delivery time|how many minutes does delivery take on average|what is the typical wait for delivery|how many minutes per delivery|how long was the average wait',
 'how long was the worst wait|how long did the slowest delivery take|what was the longest anyone waited|what was the maximum time in minutes|how many minutes did the longest delivery take',
 'what was our fastest delivery|how short was the shortest wait|how quickly did the quickest order arrive|how many minutes did the fastest delivery take|what is the least time spent on delivery',
 'how many items were sold|how many units did people buy|how many items in total|how many products did we sell|how many units were ordered altogether|count the items|add up the item quantities|how many items did customers order',
 'how many items per order on average|how many units did each order contain on average|how many products are in an average basket|how many items are typically bought at once|what is the average number of units per order',
 'how many items were in the largest basket|what is the most items bought at once|how many units did the order with the most items contain',
 'how many items were in the smallest basket|what is the fewest items in a purchase|how many units did the order with the fewest items contain',
]
singular=['','city|location|town','channel|order channel|ordering method|sales channel|platform|order source|sales platform','status|state|order status|payment status|order state|outcome']
plural=['','cities|locations|towns','channels|order channels|ordering methods|sales channels|platforms|order sources','statuses|states|outcomes|payment statuses|order statuses|order states']
enums=['','Austin Bristol Kyoto and Porto|the four cities|all our cities','app web and store|the three channels|web app and store|the website the app and our shops','refunds cancellations and payments|cancelled paid and refunded|the three statuses|paid refunded and cancelled orders']
channel=['','web|website|online|browser|web channel|website channel|site|online store','app|mobile app|phone app|mobile|application|app channel|smartphone','store|in store|shop|physical store|retail|brick and mortar|in person|retail store']
status=['','paid|settled|paid for|completed payments|marked paid|paid in full|with paid status','cancelled|canceled|voided|called off|cancelled orders|cancellations|canceled purchases|marked cancelled','refunded|returned|refunds|refunded purchases|reimbursed|sent back|marked refunded|returned for a refund']
prefaces='|please|can you|could you|tell me|work out|find|calculate|show us|what was|i need|please find|just|hey|can i see|can i get|display|list|give me|report|make a table of|figure out|give us|compute|what were|check|show me'
tails='|please|thanks|for me|in this dataset|in our order table|from the data|for the whole dataset|in the table|overall|if possible|with the numbers|include the values|and show the figures|from these rows|with totals shown|would be great|from the file'
negative='profit|net income|expenses|shipping charges|revenue after refunds|transaction fees|postcode|driver name|employee|weekday|discount code|supplier|shopper identity|products by name|brand|order id|hour of day|weekend|median|mode|ninety fifth percentile|vegetables|country|region|payment method|revenue share|fraction|proportion|percentage|ratio|coupon|growth|change since|trend|next quarter|taxes|tax|repeat customers|distinct customers|unique customers|per buyer|customer count|individual customer|unit price|average price per item|kilometres|inventory|active accounts|mileage|shipping cost|pending|delayed by more than|only in euros|over 50|over 20|less than five|under 30|at least two|with more than three|with fewer than ten|above 100|before lunch|after noon|last summer|for each day|by week|in January|in 2027|per hour|last month|today|yesterday|tomorrow|by date|in May|all months|this week|yearly|in Paris|in Tokyo|in Dubai|New York|in London|in Rome|in Spain|in Canada|delete|list order details|predict|email address|how many distinct|how many different|standard deviation|convert currency|for each product|customer names|previous quarter|per person|outliers|standard error'
negative_formats=[
 'what is the {bad} for {m}', 'show me {m} {bad}', '{bad} {conditions}',
 'give me {bad} and the {m} {conditions}', 'list the {bad} by {g}',
 'how many orders {bad} {conditions}', 'which {g} ranks first in {bad}',
 'how do {m} and {m2} compare {conditions}', 'show both {m} and {m2} by {g}',
 '{m} along with {m2} {conditions}', 'calculate {m} plus {m2} per {g}',
 'list {m} and {m2} for every {g}', 'for each {g} include {m} as well as {m2}',
 'give me {m} for each combination of {g} and {g2}', 'split {m} by {g} and {g2}',
 'group by both {g2} and {g} and return {m}', 'break down {m} by {g} then by {g2}',
 'compare the difference between {x} and {y} in {m}', 'what share of {m} came from {x}',
 'how many {group} are there in the table','what percent of {m} is from {x}',
 'which individual orders had the {extreme} {m}', 'list the {n} largest individual purchases',
 'show every single order for {x}', 'how many orders were placed in {x} or {y}',
 'leave out {x} and show {m}', 'show {m} excluding {x}',
]
groups=[
 '{ask} {conditions} per {g}', '{ask} for each {g} {conditions}',
 '{m} by {g} {conditions}', 'give {m} for each {g} {conditions}',
 '{m} grouped by {g} {conditions}', 'take {conditions} and split the {m} by {g}',
 '{conditions} break down {m} over the {group}', 'what is {m} for every {g} {conditions}',
 'give one row per {g} for {m} {conditions}', 'compare {group} by {m} {conditions}',
 'for each {g} {conditions} {ask}', 'show {m} broken down by {g} {conditions}',
 'group {conditions} orders by {g} and calculate {m}', '{conditions} {m} per {g}',
 'across {enum} give me {m} for each {g} {conditions}', 'compare {m} across {enum} {conditions}',
 '{m} for each of {enum} separately {conditions}', 'report separate values for {enum} by {m} {conditions}',
 '{conditions} show me how {m} differs by {g}', 'what are the {m} per {g} {conditions}',
 'make a list of {group} and the corresponding {m} {conditions}',
]
order=['','highest first|in descending order|largest to smallest|from high to low|biggest to smallest|from most to least|in decreasing order|ranked highest to lowest|start with the largest|most first|sorted from largest to smallest|put the highest at the top|most to least|highest to lowest|in reverse numerical order',
       'lowest first|in ascending order|smallest to largest|from low to high|smallest to biggest|from least to most|in increasing order|ranked lowest to highest|start with the smallest|least first|sorted from smallest to largest|put the lowest at the top|least to most|lowest to highest']
ranked=[
 'what {one} had the {extreme} {m} {conditions}', 'which {one} generated the {extreme} {m} {conditions}',
 'name the {one} with the {extreme} {m} {conditions}', 'show the {side} {n} {group} by {m} {conditions}',
 'which {one} had the {extreme} {m} when looking at {conditions}', 'list the {n} {group} with the {extreme} {m} {conditions}',
 'find the {n} {group} where {m} is {extreme} {conditions}', 'give the {n} {group} that {lead} by {m} {conditions}',
 'which {one} {lead} on {m} {conditions}', 'which {one} rank {place} for {m} {conditions}',
 'top {n} {group} by {m} {conditions} {direction}', '{conditions} {extreme} {n} {group} in terms of {m}',
 '{conditions} give me just the {one} with the {extreme} {m}', '{conditions} {m} per {g} {side} {n}',
 '{conditions} who came {place} in {m} among the {group} show {n}', '{n} {group} by {m} {direction} only',
]
special=[
  ('{one} with the most orders','{one} with the fewest orders'),
  ('which {one} made the most sales in credits','which {one} generated the least revenue'),
  ('which {one} spent the most per order on average','which {one} had the lowest average order amount'),
  ('which {one} had the longest average delivery','which {one} had the shortest average delivery'),
  ('which {one} had slowest deliveries on average','which {one} had fastest deliveries on average'),
  ('where did we sell the most items by {g} show {n}','where did we sell the fewest units by {g} show {n}'),
  ('which {one} sold the most items per order on average','which {one} had the fewest items per order on average'),
]
separate='for all cities combined|in all cities together|across locations combined|including every city|across the whole region combined'
all_channels='across all channels combined|for all channels together|from all sales channels|including all channels|regardless of channel'
all_status='including every status|regardless of status|all statuses together|across all statuses combined|with every status counted|including paid cancelled and refunded orders'
def varied(r):
    pick=lambda text:r.choice(text.split('|'))
    metric=r.choice([1,1,1,2,2,2,3,3,4,5,6,7,7,8,9,10,10,11,12,13])
    group=r.choice([0,0,0,1,1,2,2,3,3])
    rank=0 if not group else r.choice([0,0,0,0,0,1,1,2,2,3,3,3,4,5,6,6,6,7,8])
    by_city,by_ch,by_st=[r.randrange(1,k) if axis!=group and r.random()<.48 else 0
                          for axis,k in enumerate(v1.LENGTHS[2:5],1)]
    parts=[]
    if by_city:parts.append(pick('in|from|for|within|out of|placed in|sent to|delivered in')+' '+v1.CITIES[by_city-1])
    elif group!=1 and r.random()<.1:parts.append(pick(separate))
    if by_ch:parts.append(pick('through|from|only via|via the|on the|placed on the|using the|through the|by|at the|made on the')+' '+pick(channel[by_ch]))
    elif group!=2 and r.random()<.1:parts.append(pick(all_channels))
    if by_st:parts.append(pick('for|among|that were|only|limited to|counting|marked as|with|for the|when the status was')+' '+pick(status[by_st]))
    elif group!=3 and r.random()<.1:parts.append(pick(all_status))
    r.shuffle(parts)
    g=group or r.randrange(1,4)
    other=r.choice([i for i in [1,2,3] if i!=g])
    down=rank>=6
    amount=(rank-3)%3+1
    n=pick(['','1|one','2|two','3|three'][amount])
    many=pick(plural[g])
    single=pick(singular[g])
    x,y=r.sample(v1.CITIES,2)
    values=dict(conditions=' '.join(parts),n=n,m=pick(terms[metric]),ask=pick(questions[metric]),
       g=single,group=many,enum=pick(enums[g]),one=single if amount==1 else n+' '+many,
       m2=pick(terms[r.choice([i for i in range(1,14) if i!=metric])]),g2=pick(singular[other]),
       side='bottom' if down else 'top',lead=pick('trail|rank last|came last|finished last') if down else pick('lead|rank first|came first|finished first'),
       place=pick('last|at the bottom|lowest') if down else pick('first|at the top|highest'),
       direction=pick(order[2 if down else 1]),bad=pick(negative),x=x,y=y,
       extreme=pick('lowest|smallest|least|fewest|minimum') if down else pick('highest|greatest|largest|biggest|most|maximum'))
    bad=r.random()<.23
    if bad:
        phrase=pick(negative) if r.random()<.12 else r.choice(negative_formats)
    elif rank>=3:
        if r.random()<.26:
            j=r.randrange(len(special))
            metric=[1,2,3,7,7,10,11][j]
            phrase=special[j][down]+' {conditions}'
        else:
            phrase=r.choice(ranked).replace('top {n}','{side} {n}')
    elif group:
        phrase=r.choice(groups)
        if rank:phrase+=' '+pick(order[rank])
    else:
        phrase=pick('{ask} {conditions}|{conditions} {ask}|{m} {conditions}|for {conditions} {m}|{conditions} {m}|show {m} for {conditions}|{conditions} what was the {m}')
    if amount==1 and rank>=3:
        phrase=phrase.replace('the {n} {group}', 'the {g}').replace('{n} {group}', '{g}')
    body=phrase.format(**values).replace('for in ', 'in ').replace('for for ','for ')
    a=pick(prefaces) if r.random()<.41 else ''
    if a and body.startswith(('show ','give ','list ','find ','what ','how ','take ','compare ')):
        a=pick('please|could you|can you|just|')
    z=pick(tails) if r.random()<.36 else ''
    return ' '.join((a+' '+body+' '+z).split()),([0]*6 if bad else [metric,group,by_city,by_ch,by_st,rank])

def mixed(r):
    return basic(r) if r.random()<.24 else varied(r)

@lru_cache(maxsize=1)
def vocabulary():
    # Keep IDs stable across runs. Sampling here enumerates the wording bank.
    # Training and test data never enter through an external data file.
    words=set(base_vocabulary())
    r=random.Random(6510)
    for _ in range(12000):
        words.update(v1.tokenize(varied(r)[0]))
    return sorted(words)

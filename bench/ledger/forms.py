"""Additional noun cases, comparative constructions and conversational requests."""
# Training uses synthetic phrases. The answer labels are stored separately.
NOUN = ['',
 'order count|number of orders|total orders|orders|number of purchases',
 'revenue|total amount|order value in total|sales|total order amount|total sales|revenue in '
 'credits|turnover|sales volume',
 'average check|average amount|mean order value|average order size|average order total|mean '
 'bill|average sale|average basket value|average revenue|average receipt|average ticket|average transaction '
 'value|average value|average price of an order',
 'maximum order value|highest bill|most expensive order|highest single payment|largest amount|biggest '
 'bill|largest check|largest single order|highest value order|maximum spend',
 'minimum order value|lowest bill|cheapest order|lowest single payment|smallest amount|smallest '
 'check|smallest single order|minimum spend',
 'total delivery minutes|total wait time|total time to deliver|total time spent delivering|total delivery '
 'duration|number of minutes|combined delivery time|combined minutes',
 'average time|average delivery time|average wait time|mean delivery duration|typical delivery time|average '
 'delay|average time to deliver|average shipping time|average time in minutes|minutes on average',
 'slowest delivery|longest delivery time|longest wait|maximum duration|worst delivery time|highest number of '
 'minutes',
 'fastest delivery|shortest delivery time|shortest wait|minimum duration|best delivery time|lowest number of '
 'minutes',
 'total item count|number of items|sum of items|total units|products|units sold|items|number of units|total '
 'quantity|total quantity of items',
 'average basket size|average item count|average items per order|units per order|average quantity|average '
 'number of items|mean number of items per order|items per basket',
 'largest basket size|maximum items per order|largest item count|biggest basket|highest number of items in '
 'an order|maximum item count',
 'smallest basket size|minimum items per order|smallest item count|smallest basket|lowest number of items in '
 'an order|minimum item count']
GROUP = ['',
 'cities|towns|locations|cities grouped|city totals',
 'channels|sources|sales channels|order sources|platforms|order channels',
 'statuses|order statuses|order states|states']
MORE_WHERE = [['',
  'austin orders|austin customers|around austin',
  'bristol orders|in the city of bristol',
  'kyoto orders',
  'porto orders|in the city of porto'],
 ['',
  'website|web purchases|online|on our website|through the website|using the website|via the website|on '
  'web|web channel|website sales|site|using web',
  'app purchases|mobile app|mobile|in the mobile app|using the app|through our app|app sales|app channel|via '
  'app|app orders|via mobile|from app',
  'stores|shops|physical stores|shop|retail stores|in person|in a store|brick and mortar|at retail '
  'stores|purchased in store|retail channel|through stores|in-store orders'],
 ['',
  'only paid orders|have been paid|paid for|paid ones|paid status|payments|paid sales|marked as paid|paid '
  'only|completed payments',
  'all cancelled orders|canceled orders|only cancelled|cancelled orders|cancellations|cancelations|were '
  'canceled|cancelled status|cancelled sales|have been cancelled|got cancelled',
  'refunds|refunded orders|returned orders|returns|were refunded|have been refunded|refunded only|refunded '
  'sales|got refunded']]
INTRO = ['order|rank|sort|compare|give me|list|rank all|please sort|sort the|break down|return|show '
 'all|show|find|what are the|put the|which are the|tell me the',
 'by|in order of|by their|according to|based on|sorted by|ranked by|in terms of|with the|from|ranked '
 'on|for|using|of']
STYLES = ['',
 'in descending order of|ranked from high to low|highest to lowest|largest to smallest|from biggest to '
 'smallest|decreasing|from highest to lowest|in descending order',
 'in ascending order of|ranked from low to high|lowest to highest|smallest to largest|from smallest to '
 'biggest|increasing|from lowest to highest|in ascending order',
 'highest|best|top|winner|largest|with the most|greatest|leading|single best',
 'two with the highest|two largest|two leading|top two|top 2',
 'three with the highest|three largest|three leading|top three|top 3',
 'smallest|lowest|worst|with the least|last|bottom|fewest',
 'two with the lowest|two smallest|bottom two|bottom 2',
 'three with the lowest|three smallest|bottom three|bottom 3']
FILLERS = ('what|where|with a|on|among all|which|just for|placed via|only for|report the|for all|across all|what is '
 'the|a|an|were|was|had|can you|will you|from all|and|together|there|all the|based on|all of|listed|have|sum '
 'up|orders of|placed through|taken|processed|done|data|sorted|noting the|split '
 'the|calculated|money|calculated for|their|made|through|about the|made in|when|we|you|tell|made '
 'using|analysis|could you show|would you tell me')
OUTSIDE = ('median delivery time|number of unique customers|wages|stock|taxes|conversion|amount over 100|less '
 'than|instead of|different cities|people|unique users|in france|name of buyer|by date|day of the week|per '
 'week|last 30 days|too late|discounts|item price|ticket number|fall|change|increase|two cities '
 "combined|unpaid|exclude|day|month|week|today's|last friday|for 2024|dates|forecasts|forecast|not "
 'from|managers|billing information|addresses|which products|customer ids|region|id|contact|delivery '
 'cost|duration over|order details')
NATURAL = [['how many', 'orders', 'are there'],
 ['what is the', 'of orders'],
 ['how many', 'purchases', 'were made'],
 ['how many orders are', 'in our dataset']]
EXTRA_TERMS=[NOUN,GROUP,STYLES,INTRO,MORE_WHERE,OUTSIDE,FILLERS,NATURAL]

def conversational(r,m,group,filters,rank,pools):
    choose=lambda s:r.choice(s.split('|'))
    groups,measures,locations,top,which=pools
    f=[choose(pool[idx] if r.random()<.54 else locations[i][idx]) for i,(pool,idx) in enumerate(zip(MORE_WHERE,filters)) if idx]
    r.shuffle(f)
    metric=choose(NOUN[m] if r.random()<.65 else measures[m])
    field=choose(GROUP[group]) if group else ''
    lead=choose(INTRO[0])
    order=choose(STYLES[rank] if r.random()<.50 else top[rank])
    if not rank and group and r.random()<.7:field=choose(groups[group])
    if rank in [3,6] and r.random()<.35:field=choose(which[group])
    if rank:
        sep=choose(INTRO[1])
        chunks=r.choice([[lead,field,sep,metric,order],[lead,order,field,sep,metric],[field,order,metric],
                        [order,field,sep,metric],[metric,field,order],[field,sep,metric,order]])
    else:
        if m==1 and r.random()<.57:
            a,b,c=r.choice([NATURAL[0],NATURAL[2]])
            chunks=[a,*f,b,c,field]
            f=[]
        else:
            chunks=r.choice([[lead,field,metric],[metric,field],[lead,metric,field],[field,metric]])
    for condition in f:
        chunks.insert(r.randrange(len(chunks)+1) if r.random()<.37 else len(chunks),condition)
    if r.random()<.65:chunks.insert(r.randrange(len(chunks)+1),choose(FILLERS))
    if r.random()<.12:
        chunks.insert(r.randrange(len(chunks)+1),choose(OUTSIDE))
        return ' '.join(chunks), [0]*6
    return ' '.join(chunks),[m,group,*filters,rank]

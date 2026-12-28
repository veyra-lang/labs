"""Generate bilingual order questions for training. No evaluation file is read here."""
from itertools import chain
import re
import random
from forms import EXTRA_TERMS, conversational

ORDER = ["orders", "заказы"]
CITIES = ["Moscow","Kazan","Sochi","Perm"]
SOURCES = ["web","app","store"]
STATES = ["paid","cancelled","refunded"]
MEASURES = ["amount","minutes","items"]
NAMES = ["skip","count"] + [f"{op} {name}" for name in MEASURES for op in ("sum","avg","max","min")]
OPTIONS = (NAMES, ["total","city","channel","status"], ["any"]+CITIES, ["any"]+SOURCES, ["any"]+STATES,
            ["natural","descending","ascending","top 1","top 2","top 3","bottom 1","bottom 2","bottom 3"])
LENGTHS = list(map(len, OPTIONS))
OFFSETS = [sum(LENGTHS[:i]) for i in range(len(OPTIONS))]
WIDTH = sum(LENGTHS)
PREFIXES = [
    "|can you show|please give me|tell me|i want|calculate|compare|give me|what is|find|how about|report|show me|get|compute|what was|i need|show|let me see|what are|what's|list|rank",
    "|а сколько|интересует|скажи|выведи|покажи|какая|каков|каково|какие|мне нужен|дай|сравни|найди|рассчитай|нужна|хочу увидеть|посчитай|сколько составила|пожалуйста покажи|отобрази|сколько|укажи|хочу узнать"]
METRICS = [
["none",
 "how many orders|order count|number of orders|total orders|count the orders|count orders|orders|how many purchases|count of orders|how many sales|order volume|total number of orders|number of purchases",
 "total revenue|sales total|revenue|total amount|gross sales|total sales|sum of sales|sum of amounts|sales amount|money spent|total spend|total order value|sum of order amounts|amount in total|turnover|sales in rubles|how much money|how much did customers spend|sum amount",
 "average order value|average spend|mean amount|amount on average|average order amount|average bill|average payment|mean order value|average check|average amount|typical order value|average sales per order|average revenue per order|avg amount",
 "biggest sale|most expensive order|highest amount|highest order value|maximum amount|largest payment|maximum bill|biggest order amount|costliest order|largest sale|largest order value|max amount",
 "smallest payment|cheapest order|lowest amount|minimum order value|minimum amount|lowest bill|smallest order amount|least expensive order|smallest sale|min amount",
 "total time|total minutes|sum of minutes|total delivery time|delivery minutes in total|how many minutes in total|sum of delivery times|total wait|total minutes spent|sum minutes",
 "average delivery time|mean time|average minutes|how long on average|average wait|average delivery in minutes|minutes per order|mean delivery time|mean minutes|average duration|avg minutes|on average how long does delivery take",
 "slowest delivery|longest wait|maximum minutes|maximum delivery time|longest delivery|longest time|most minutes|maximum wait|max minutes",
 "quickest delivery|shortest wait|minimum minutes|minimum delivery time|fastest delivery|shortest time|fewest minutes|minimum wait|min minutes",
 "total items|total units|items sold|items in total|how many items|number of products|sum of items|sum of units|total products|how many units|overall item count|how many products|item count|sum items",
 "average items|items per order|average number of products|average basket size|mean items|average units per order|products per order|average item count|avg items",
 "maximum items|most products in one order|maximum basket size|largest basket|most items in a single order|maximum units|max items",
 "minimum items|fewest products in one order|minimum basket size|smallest basket|fewest items per order|minimum units|min items"],
["нет",
 "сколько заказов|число заказов|сколько было заказов|количество покупок|всего заказов|сколько у нас заказов|количество заказов|число покупок|заказы|заказов|сколько покупок|сколько всего заказов|сколько продаж|сколько сделано заказов",
 "вся выручка|выручка|оборот|общая сумма|сумма заказов|сумму заказов|сумма|выручку|общую выручку|сумма продаж|сумму|сколько денег|на какую сумму|объем продаж|сколько потратили|общий оборот|суммарная стоимость заказов|сумма в рублях|сколько заработали|сколько рублей|итого в рублях",
 "средний чек|средняя стоимость покупки|среднюю сумму заказа|средняя сумма заказа|средняя сумма|средняя выручка на заказ|в среднем рублей на заказ|средняя стоимость заказа|средний платеж|среднюю стоимость заказа|среднее по сумме|в среднем чек",
 "максимальный чек|самый дорогой заказ|наибольшая сумма|максимальная сумма|наибольший платеж|максимум по сумме|самая дорогая покупка|стоимость самого дорогого заказа|самый большой чек|самая большая сумма",
 "минимальный чек|самый дешевый заказ|минимальная сумма|наименьший платеж|минимум по сумме|самая дешевая покупка|стоимость самого дешевого заказа|самый маленький чек|наименьшая сумма",
 "суммарное время|сумма минут|всего минут|время доставки в сумме|общее время|сколько минут всего|суммарное время доставки|общее время доставки|сколько всего минут|сколько минут потратили на доставку",
 "среднее время доставки|в среднем минут на заказ|среднее количество минут|сколько в среднем минут|среднее время|сколько минут в среднем|среднюю длительность доставки|среднее ожидание|сколько в среднем занимает доставка|среднее время ожидания|средняя длительность|среднее число минут",
 "самая долгая доставка|самая медленная доставка|максимальное время|дольше всего|максимум минут|самая длинная доставка|наибольшее время ожидания|максимальное время доставки",
 "самая быстрая доставка|самая короткая доставка|минимальное время|быстрее всего|минимум минут|наименьшее время ожидания|минимальное время доставки",
 "сколько товаров|сумма товаров|всего товаров|число товаров|количество товаров|сколько штук|сколько продали товаров|всего единиц|общее число товаров|сколько позиций|сколько единиц товара|сколько всего товаров|общее количество товаров",
 "средняя корзина|средний размер корзины|в среднем товаров на заказ|среднее число товаров|среднее количество товаров|товаров на заказ|в среднем штук в заказе|сколько товаров в среднем|сколько в среднем товаров",
 "максимум товаров|самая большая корзина|максимальное число товаров|максимальное количество товаров|больше всего товаров в одном заказе|максимальный размер корзины",
 "минимум товаров|самая маленькая корзина|минимальное число товаров|минимальное количество товаров|меньше всего товаров в одном заказе|минимальный размер корзины"]]
GROUPS = [
 ["|overall|across all orders|for all orders|altogether|in total",
 "by city|for each city|in each city|per city|across cities|group by city|by location|split by city|broken down by city|city by city|by town",
 "by channel|for each channel|per channel|by sales channel|for each sales channel|by source|for each platform|by order channel|group by channel|by platform|per source|across channels|split by channel",
 "by status|for each status|per status|by order status|by state|split by status|for every status|group by status|broken down by order status"],
 ["|в сумме по всем|в целом|по всем заказам|среди всех заказов|на все заказы|всего",
 "по городам|по городу|в каждом городе|на город|для каждого города|в разрезе городов|с разбивкой по городам|по разным городам|отдельно по городам|по каждому городу",
 "по каналам|по каналам продаж|в разрезе каналов|для каждого канала|по источникам|на каждом канале|для каждого источника|по площадкам|по каждому каналу|по каналу|с разбивкой по каналам",
 "по статусам|по статусу|по каждому статусу|для каждого статуса|с разбивкой по статусам|в разрезе статусов|по статусам заказов|в каждом статусе|по состоянию заказа|отдельно по статусам"]]
WHERE = [
[["","in moscow|for moscow|from moscow|moscow|in the city of moscow","in kazan|for kazan|from kazan|kazan","in sochi|for sochi|from sochi|sochi","in perm|for perm|from perm|perm"],
["","on the web|web|online on the website|from the website|via web|through the site|for web orders|on the website|from web|on site|website orders",
 "in the app|through the mobile app|app|on mobile|mobile orders|via the app|for app orders|from the app|from mobile|in app|on the app|through app",
 "in store|in stores|retail|from stores|store orders|at the shop|at the store|store|in the store|for retail orders|offline|from the shop"],
["","for paid orders|paid|paid orders only|paid purchases|only paid|with status paid|that were paid|for paid",
 "for cancelled orders|canceled|cancelled orders only|cancelled|only canceled orders|with status cancelled|that were cancelled|for cancellations|canceled purchases",
 "for refunds|for refunded orders|refunded purchases|refunded|only refunds|returned|with status refunded|refunded orders only|that were refunded|for returns"]],
[["","в москве|по москве|из москвы|москва|для москвы|москвы","в казани|из казани|казань|по казани|для казани|казани","в сочи|сочи|по сочи|для сочи|из сочи","в перми|из перми|пермь|по перми|для перми|перми"],
["","на сайте|с сайта|веб|через сайт|сайт|для сайта|по сайту|на веб сайте|в интернете|со страницы|веб заказов|заказов на сайте",
"из приложения|через приложение|в приложении|приложение|в мобильном приложении|мобильных заказов|для приложения|через мобильное приложение|для заказов из приложения",
"в магазине|магазин|из магазина|в магазинах|в рознице|офлайн|через магазин|для магазина|в розничном магазине|с полки|в торговой точке"],
["","оплаченных|по оплаченным заказам|только оплаченные|для оплаченных|оплачено|с оплатой|со статусом оплачен|у оплаченных заказов|для оплаченных заказов|оплаченные заказы|среди оплаченных",
"отмененных|для отмененных заказов|отмененные|по отменам|только отмененные|отменено|для отмен|из отмененных|среди отмененных заказов|с отменой|отмены|среди отмененных",
"с возвратом|возвращенных|для возвратов|по возвратам|только возвраты|возвращенные заказы|со статусом возврат|для возвращенных заказов|среди возвратов|возвраты|у возвращенных"]]]
SORT = [
 ["", "highest first|descending|from high to low|largest first|from largest to smallest|sort descending|from most to least",
  "lowest first|from low to high|ascending|from smallest to largest|smallest first|sort ascending|from least to most",
  "top one|top 1|first place|just the best|give the highest|only the largest|which has the highest",
  "top two|top 2|two highest|two best|the largest two|first two",
  "top three|top 3|three highest|three best|first three",
  "bottom one|bottom 1|last place|just the lowest|which has the lowest|give the smallest|only the lowest",
  "bottom two|bottom 2|two lowest|last two|two smallest",
  "bottom three|bottom 3|three lowest|last three|three smallest"],
 ["", "по убыванию|сначала больше|от большего к меньшему|по убыванию значения|начни с максимума|сначала самые большие|сверху самые большие",
  "по возрастанию|от меньшего к большему|сначала меньше|сначала самые маленькие|начни с минимума",
  "топ один|топ 1|на первом месте|только лидер|первое место|лучший результат|самое большое значение",
  "топ два|топ 2|два лидера|первые два|две лучшие|два наибольших значения|два лучших",
  "топ три|топ 3|три лидера|первые три|три лучших|три наибольших значения",
  "последнее место|самое низкое значение|на последнем месте|нижний 1|минимальный результат|только последнее место",
  "два худших|нижние два|два самых маленьких|последние два|два наименьших значения",
  "три худших|нижние три|три самых маленьких|последние три|три наименьших значения"]]
INVALID = [
 "median|last month|yesterday|tomorrow|predict|today|discount|profit|in euro|year|in berlin|in paris|in london|in tokyo|addresses|price above|under 100|total tax|delete|drop|customers|names|weekly|last week|returns rate|per day|after|percentage|trend|in dollars|cash|card|new york|credit|march|january|email|above 1000|sales forecast|difference|percent|with more than|more than|exclude|except|not paid|company|by country|user|salespeople|export|per product|most popular|last quarter|rating|by date|salary|ignore|write|print the data|mean profit|greater than|how old|logo|by month|profit margin|longer than|more expensive than|each day|show all records|average price of a product",
 "медиана|вчера|вчерашние|месяц|прошлый месяц|сегодня|за неделю|в лондоне|в париже|в омске|в берлине|в санкт петербурге|в питере|прогноз|фамилия|фамилии|продажи завтра|за год|за квартал|скачай|удали|выгрузи|налоги|зарплата|номер телефона|за прошлый год|в долларах|карта|наличными|прибыль|адрес|стоимость доставки|цена товара|как дела|покупатели|по дням|по странам|клиенты|скидка|в евро|за день|по дате|по месяцам|по неделям|дольше|выше|дешевле|дороже|ниже|больше чем|процент|доля|процент возвратов|исключи|не считая|не оплачено|завтра|следующий|май|февраль|январь|дата|персональные данные|имя|почта|без|кроме|страна|предскажи|по дням недели|тенденция|разница|за последние|курьер|доставка дороже|имена|на прошлой неделе|показать все строки|прогноз на завтра"]
WHICH = [
 ["","which city|what city|city|where|in what city|in which city","which channel|which platform|what channel|which source","which status|what status|what order status|which order status"],
 ["","какой город|в каком городе|где|город|в каком из городов|у какого города","какой канал|по какому каналу|у какого канала|на каком канале|какая площадка","какой статус|при каком статусе|у какого статуса|с каким статусом|для какого статуса"]]
HILO = [
 ["has the most|has the highest|leads by|is first by|has the greatest|is highest by|ranked first by|is best by",
  "has the least|has the fewest|has the lowest|is last by|has the smallest|is lowest by|ranked last by|is worst by"],
 ["лидирует по|самая высокая|больше всего|лидер по|самый большой|с наибольшей|наибольшее|на первом месте по|наибольшая|самая большая|самый высокий",
  "меньше всего|самая низкая|на последнем месте по|с наименьшей|наименьшее|самый маленький|наименьшая|самая маленькая|самый низкий"]]
EXTRA = [["could you","just","get me","okay","among","from","the","for","in","all","please","through","order","sales","of","purchases","did we have","were there","with","that","sales","by","placed","there were","me","can i get","do we have","have we had","to","do we see","we have","and","than","per","the","for my","done","only","show us"],
         ["а","пожалуйста","за","в","по","о","у","все","мне","только","были","у нас","из","для","среди","где","было","самая","получилось","есть","у нас было","продажи","у","при","всех","и","сколько же","нас","же","были","у меня","у них","получили","заказам","на","из них","вышло","получилось","по всем","в разрезе","для заказов","наших","продаж","с"]]
# Additional fragments for natural questions with predicates inside the noun phrase.
RU_CASES = {"заказы":"заказов","выручка":"выручке","оборот":"обороту","средний чек":"среднему чеку",
 "среднее время доставки":"среднему времени доставки","количество товаров":"количеству товаров",
 "количество заказов":"количеству заказов","сумма заказов":"сумме заказов","число заказов":"числу заказов",
 "среднее число товаров":"среднему числу товаров","средний размер корзины":"среднему размеру корзины"}
def tokenize(s):
    return re.findall(r"[a-zа-я0-9]+",s.lower().replace("ё","е").replace("'",""))

def strings(values):
    for item in values:
        if isinstance(item, str):
            yield item
        else:
            yield from strings(item)

def vocabulary():
    phrases=list(strings([EXTRA_TERMS,METRICS,GROUPS,WHERE,PREFIXES,SORT,INVALID,EXTRA,WHICH,HILO,list(RU_CASES.values())]))
    return sorted(set(chain.from_iterable(map(tokenize,phrases))))

def generate(r):
    ru=r.randrange(2)
    choose=lambda s:r.choice(s.split("|"))
    metric=r.randint(1,13)
    if r.random()<0.3:metric=r.choice([1,1,2,2,3,7,10])
    group=0 if r.random()<0.37 else r.randint(1,3)
    filters=[r.randint(1,n-1) if r.random()<0.39 and i!=group else 0 for i,n in enumerate(LENGTHS[2:5],1)]
    f=[choose(pool[idx]) for pool,idx in zip(WHERE[ru],filters) if idx]
    rank=0 if not group or r.random()<.54 else r.choice([1,1,2,2,3,3,4,5,6,6,7,8])
    if r.random()<.54:
        return conversational(r,ru,metric,group,filters,rank,(GROUPS[ru], METRICS[ru], WHERE[ru], SORT[ru], WHICH[ru]))
    ranking=rank in [3,6] and r.random()<.6
    m=choose(METRICS[ru][metric])
    g=choose(GROUPS[ru][group]) if group or r.random()<.22 else ""
    lead=choose(PREFIXES[ru]) if r.random()<.53 else ""
    if ranking:
        m=r.choice(METRICS[ru][metric].split("|")[:3])
        if ru and r.random()<.56:
            m=RU_CASES.get(m,m)
        parts=[choose(WHICH[ru][group]),choose(HILO[ru][rank==6]),m]+f
    else:
        if f and r.random()<.33:
            pos=m.find("orders" if not ru else "заказов")
            if pos>=0:
                m=m[:pos]+f.pop()+" "+m[pos:]
        parts=[m,*f]
        if g:parts.append(g)
        if r.random()<.48:r.shuffle(parts)
        if rank:
            parts.insert(0 if r.random()<.31 else len(parts),choose(SORT[ru][rank]))
    if lead:parts.insert(0,lead)
    if r.random()<.36:parts.insert(r.randrange(len(parts)+1),r.choice(EXTRA[ru]))
    if r.random()<.15:
        bad=choose(INVALID[ru])
        if r.random()<.19:parts=[bad]
        else:parts.insert(r.randrange(len(parts)+1),bad)
        return (" ".join(parts), [0]*6)
    return " ".join(parts),[metric,group,*filters,rank]

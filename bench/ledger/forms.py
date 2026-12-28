"""Additional noun cases, comparative constructions and conversational requests."""
# Nominative, genitive, and 'by metric' phrases. Training samples never
# contain gold labels, SQL keywords or privileged customer information.
NOUN = [
 ["",
 "order count|number of orders|total orders|orders|number of purchases",
 "revenue|total amount|order value in total|sales|total order amount|total sales|revenue in rubles|turnover|sales volume",
 "average check|average amount|mean order value|average order size in rubles|average order total|mean bill|average sale|average basket value|average revenue|average receipt|average ticket|average transaction value|average value|average price of an order",
 "maximum order value|highest bill|most expensive order|highest single payment|largest amount|biggest bill|largest check|largest single order|highest value order|maximum spend",
 "minimum order value|lowest bill|cheapest order|lowest single payment|smallest amount|smallest check|smallest single order|minimum spend",
 "total delivery minutes|total wait time|total time to deliver|total time spent delivering|total delivery duration|number of minutes|combined delivery time|combined minutes",
 "average time|average delivery time|average wait time|mean delivery duration|typical delivery time|average delay|average time to deliver|average shipping time|average time in minutes|minutes on average",
 "slowest delivery|longest delivery time|longest wait|maximum duration|worst delivery time|highest number of minutes",
 "fastest delivery|shortest delivery time|shortest wait|minimum duration|best delivery time|lowest number of minutes",
 "total item count|number of items|sum of items|total units|products|units sold|items|number of units|total quantity|total quantity of items",
 "average basket size|average item count|average items per order|units per order|average quantity|average number of items|mean number of items per order|items per basket",
 "largest basket size|maximum items per order|largest item count|biggest basket|highest number of items in an order|maximum item count",
 "smallest basket size|minimum items per order|smallest item count|smallest basket|lowest number of items in an order|minimum item count"],
 ["",
 "число заказов|количество заказов|количества заказов|количеству заказов|числа заказов|числу заказов|числу покупок|количеству покупок|количестве заказов|заказов|заказами|числом заказов|количеством заказов",
 "выручка|выручку|выручке|выручки|выручкой|сумма продаж|сумме продаж|сумме заказов|общей сумме заказов|общей суммы|заработали денег|общей стоимости|общей выручке|стоимости всех заказов|оборот|обороту|оборота|объему продаж|суммарной выручке|выручки в рублях|суммарной стоимости",
 "средний чек|среднему чеку|среднего чека|среднем чеке|средним чеком|средней сумме заказа|средняя стоимость|средней стоимости заказа|средней суммы|средней выручке с заказа|средний размер чека|средней сумме|средняя цена заказа|среднюю стоимость|усредненный чек",
 "максимальный чек|максимальной сумме|самого дорогого заказа|максимальному чеку|самому дорогому заказу|наибольшему чеку|максимального чека|самой дорогой покупки|максимальную сумму|самую большую сумму|самый крупный чек|самую дорогую покупку",
 "минимальный чек|минимальной сумме|самого дешевого заказа|минимальному чеку|самому дешевому заказу|минимального чека|самой дешевой покупки|минимальную сумму|самую маленькую сумму|самую дешевую покупку",
 "общее время|суммарному времени|общему времени доставки|общего времени|сумме минут|общую длительность доставки|суммарное число минут|сумме времени доставки|суммарному времени доставки|общей длительности",
 "среднее время доставки|среднему времени|среднего времени|среднему времени доставки|среднего времени доставки|средней длительности|среднюю продолжительность доставки|среднее время в минутах|среднее время на доставку|средняя доставка|средняя длительность доставки|среднему сроку доставки|среднему ожиданию|средним временем доставки|средней скорости доставки",
 "самая долгая доставка|максимальному времени|времени самой долгой доставки|максимального времени|самую долгую доставку|максимальному количеству минут|максимальной длительности|самое долгое ожидание",
 "самая быстрая доставка|минимальному времени|минимального времени|самую быструю доставку|минимальному количеству минут|минимальной длительности|времени самой быстрой доставки|самое короткое ожидание",
 "количество товаров|количеству товаров|числу единиц|общему количеству товаров|числу товаров|количества товаров|сумме товаров|количеству позиций|количеству штук|число единиц|число позиций|числа товаров|товаров|единиц|штук",
 "среднее количество товаров|среднему числу товаров|среднее число позиций|среднему количеству товаров|среднее число штук|среднему размеру корзины|среднему числу позиций|среднего числа товаров|среднего размера корзины|средний размер заказа в штуках|средней корзине|среднему числу товаров на заказ",
 "максимум товаров|максимальному числу товаров|максимального количества товаров|максимальному размеру корзины|наибольшее число товаров в заказе|самую большую корзину|самому большому заказу в штуках",
 "минимум товаров|минимальному числу товаров|минимального количества товаров|минимальному размеру корзины|наименьшее число товаров в заказе|самую маленькую корзину|корзине с наименьшим числом товаров"]]
GROUP = [[ "", "cities|towns|locations|cities grouped|city totals", "channels|sources|sales channels|order sources|platforms|order channels",
"statuses|order statuses|order states|states"],
["","города|города заказов|городов|все города|городам|городу|город|разные города|городами",
 "каналы|каналов|канал|все каналы|каналам|источники|каналы продаж|способы заказа|площадки|каналов продаж",
 "статусы|статусов|статус|статусам|все статусы|статусы заказа|состояния заказов|статусы заказов"]]
MORE_WHERE=[
 [["","moscow orders|moscow customers|around moscow","kazan orders|in the city of kazan","sochi orders","perm orders|in the city of perm"],
 ["","website|web purchases|online|on our website|through the website|using the website|via the website|on web|web channel|website sales|site|using web",
 "app purchases|mobile app|mobile|in the mobile app|using the app|through our app|app sales|app channel|via app|app orders|via mobile|from app",
 "stores|shops|physical stores|shop|retail stores|in person|in a store|brick and mortar|at retail stores|purchased in store|retail channel|through stores|in-store orders"],
 ["","only paid orders|have been paid|paid for|paid ones|paid status|payments|paid sales|marked as paid|paid only|completed payments",
 "all cancelled orders|canceled orders|only cancelled|cancelled orders|cancellations|cancelations|were canceled|cancelled status|cancelled sales|have been cancelled|got cancelled",
 "refunds|refunded orders|returned orders|returns|were refunded|have been refunded|refunded only|refunded sales|got refunded"]],
 [["","московские|московских|москву|москвой|для москвы|в городе москве","казанские|казанских|казань|казанью|казань город|в городе казани",
 "сочинские|сочинских|город сочи|в городе сочи","пермские|пермских|город пермь|в городе перми"],
 ["","сайта|сайте|через веб|вебсайт|с веб сайта|веб сайта|сайту|веб каналу|онлайн|вебсайта|сайтом|на вебсайте|онлайн заказов|через интернет",
 "приложения|приложении|мобильного приложения|приложению|в приложении|для мобильного приложения|приложение|мобильные|мобильный канал|в мобильном",
 "магазина|магазине|магазинах|через магазины|из магазинов|магазины|в обычном магазине|магазину|магазинов|в офлайне|офлайне|в точках продаж|в розничных магазинах|офлайн заказов"],
 ["","для оплаченных покупок|по оплаченным|оплаченные|оплаченный|оплачен|оплаченные покупки|оплачено|со статусом оплачено|оплаченных заказов|среди оплаченных заказов|оплаченных покупок|оплаченные заказы|оплачены|которые оплатили|уже оплатили|оплаченным",
 "для отмененных покупок|отмененные заказы|со статусом отменен|отмены|отменам|за отмененные|отмененным|отменены|которые отменили|отменили|отмененных заказов|по отмененным|при отмене|со статусом отменено|отменен",
 "после возврата|возврат|с возвратами|возвратами|возвратов|по возвращенным|возвращенные|возвращенным|возвратам|вернули|с возвратами|возвращенных заказов|возвращенные покупки|со статусом возвращен|возвращено|которые вернули"]]]
INTRO=[["order|rank|sort|compare|give me|list|rank all|please sort|sort the|break down|return|show all|show|find|what are the|put the|which are the|tell me the",
 "by|in order of|by their|according to|based on|sorted by|ranked by|in terms of|with the|from|ranked on|for|using|of"],
 ["отсортируй|выведи|покажи|сравни|ранжируй|расставь|расположи|составь рейтинг|назови|выбери|найди|укажи|какие|перечисли|каковы|сгруппируй|отобрази|сгруппировать|выдай",
 "по|по величине|по значению|в порядке|в зависимости от|с|по размеру|исходя из|для|по показателю|в порядке убывания|в порядке возрастания"]]
STYLES = [["","in descending order of|ranked from high to low|highest to lowest|largest to smallest|from biggest to smallest|decreasing|from highest to lowest|in descending order",
  "in ascending order of|ranked from low to high|lowest to highest|smallest to largest|from smallest to biggest|increasing|from lowest to highest|in ascending order",
  "highest|best|top|winner|largest|with the most|greatest|leading|single best",
  "two with the highest|two largest|two leading|top two|top 2",
  "three with the highest|three largest|three leading|top three|top 3",
  "smallest|lowest|worst|with the least|last|bottom|fewest",
  "two with the lowest|two smallest|bottom two|bottom 2",
  "three with the lowest|three smallest|bottom three|bottom 3"],
 ["","в порядке убывания|убывание|от максимума к минимуму|от большего|в обратном порядке|начиная с наибольшего|сначала наибольшие|вниз",
  "в порядке возрастания|возрастание|от минимума к максимуму|от меньшего|начиная с наименьшего|сначала наименьшие",
  "самый большой|с максимальным|с наибольшим|с самым большим|лучший|с наибольшей|максимальная|лидирует|больше всего|выше всего|самый высокий",
  "два самых больших|первые 2|два с наибольшим|два с максимальным|двух лидеров|двух лучших|топ 2|двух городов с наибольшей|два лучших|первую двойку",
  "три самых больших|первые 3|трех лидеров|трех лучших|топ 3|три лучших|первую тройку",
  "самый маленький|с минимальным|с наименьшим|минимальная|самый низкий|худший|с наименьшей|меньше всего|ниже всего|наименьший|с самым маленьким",
  "два с наименьшим|два с самым низким|два с минимальным|два последних|двух худших|последние 2|два наименьших",
  "три с наименьшим|три с самым низким|трех худших|три последних|последние 3|три наименьших"]]
FILLERS=["what|where|with a|on|among all|which|just for|placed via|only for|report the|for all|across all|what is the|a|an|were|was|had|can you|will you|from all|and|together|there|all the|based on|all of|listed|have|sum up|orders of|placed through|taken|processed|done|data|sorted|noting the|split the|calculated|money|calculated for|their|made|through|about the|made in|when|we|you|tell|made using|analysis|could you show|would you tell me",
"как|какая|каковы|сколько составил|по всем|всех|во всех|на|для всех|отдельно|посчитай мне|вывести|посчитать|запрос на|данные по|сделай|построй|расскажи|найти|только по|оформленных|был|составляет|вышло|сделанных|получилось|составил|взятых|среди всех|какой|заказов|продаж|по заказам|среди заказов|какая была|и|наших|пожалуйста|как распределяется|на сумму|у которых|расчитай|была|доставки|на каждый|где было|для всех заказов|вместе|продано|пришло|скольких|оформлено|заказы из|напиши|по данным|получилось бы|включая|сделано|разбей|итоговую|учти|отдельности|будет|считаем|равна"]
OUTSIDE=["median delivery time|number of unique customers|wages|stock|taxes|conversion|amount over 100|less than|instead of|different cities|people|unique users|in france|name of buyer|by date|day of the week|per week|last 30 days|too late|discounts|item price|ticket number|fall|change|increase|two cities combined|unpaid|exclude|day|month|week|today's|last friday|for 2024|dates|forecasts|forecast|not from|managers|billing information|addresses|which products|customer ids|region|id|contact|delivery cost|duration over|order details",
"уникальных покупателей|номера заказов|медиану|маржа|медианное|по дням|по адресу|количество клиентов|выгрузить|прошлой недели|последние дни|неделю назад|текущем месяце|сутки|доля от|процентах|разницу|клиентов|дате|страну|фамилию|кто|через сколько дней|последний месяц|последнее время|возврат средств завтра|предыдущий год|менеджер|рейтинг товара|вероятность|в процентах|следующую неделю|номер заказа|список покупателей|доллары|покупателей|неоплаченных|не включая|исключая|персонал|в краснодаре|новосибирске|пензе|в екатеринбурге|рост|относительно|по товарам|по клиенту|свыше|рублей и более|два города вместе|дороже 1000|за январь|за 2025|за вчера|по неделям|этот месяц|медианную|по курьерам|медианный|выше среднего|прогнозируемую|по категориям|дешевле 500|построй график|добавь строку"]
NATURAL=[
[["how many","orders","are there"],["what is the","of orders"],["how many","purchases","were made"],["how many orders are","in our dataset"]],
[["сколько","заказов","было"],["какой","у заказов"],["сколько было","заказов","всего"],["какое","у заказов"]]]
EXTRA_TERMS=[NOUN,GROUP,STYLES,INTRO,MORE_WHERE,OUTSIDE,FILLERS,NATURAL]

def conversational(r,ru,m,group,filters,rank,pools):
    choose=lambda s:r.choice(s.split('|'))
    groups,measures,locations,top,which=pools
    f=[choose(pool[idx] if r.random()<.54 else locations[i][idx]) for i,(pool,idx) in enumerate(zip(MORE_WHERE[ru],filters)) if idx]
    r.shuffle(f)
    metric=choose(NOUN[ru][m] if r.random()<.65 else measures[m])
    field=choose(GROUP[ru][group]) if group else ''
    lead=choose(INTRO[ru][0])
    order=choose(STYLES[ru][rank] if r.random()<.50 else top[rank])
    if not rank and group and r.random()<.7:field=choose(groups[group])
    if rank in [3,6] and r.random()<.35:field=choose(which[group])
    if rank:
        sep=choose(INTRO[ru][1].split('|в порядке убывания')[0])
        chunks=r.choice([[lead,field,sep,metric,order],[lead,order,field,sep,metric],[field,order,metric],
                        [order,field,sep,metric],[metric,field,order],[field,sep,metric,order]])
    else:
        if m==1 and r.random()<.57:
            a,b,c=r.choice([NATURAL[ru][0],NATURAL[ru][2]])
            chunks=[a,*f,b,c,field]
            f=[]
        else:
            chunks=r.choice([[lead,field,metric],[metric,field],[lead,metric,field],[field,metric]])
    for condition in f:
        chunks.insert(r.randrange(len(chunks)+1) if r.random()<.37 else len(chunks),condition)
    if r.random()<.65:chunks.insert(r.randrange(len(chunks)+1),choose(FILLERS[ru]))
    if r.random()<.12:
        chunks.insert(r.randrange(len(chunks)+1),choose(OUTSIDE[ru]))
        return ' '.join(chunks), [0]*6
    return ' '.join(chunks),[m,group,*filters,rank]

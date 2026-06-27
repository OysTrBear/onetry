
////////////////// TreeSearchAI //////////////////
TreeSearchAI=function(){
    AIPlayer.call(this)
    return this
}
TreeSearchAI.prototype = Object.create(AIPlayer.prototype)
TreeSearchAI.prototype.constructor = TreeSearchAI

TreeSearchAI.prototype.SEARCH_DEPTH=4
TreeSearchAI.prototype.WIN_SCORE=10000
TreeSearchAI.prototype.LOSE_SCORE=-10000
TreeSearchAI.prototype.SEARCH_TIME_LIMIT=7000 // 搜索时间限制7秒

TreeSearchAI.prototype.changeTurn=function(){
    var thisplayer = this
    thisplayer.game.lock=1
    var where = thisplayer.where()
    setTimeout(function(){
        thisplayer.game.lock=0
        if(where) thisplayer.game.putxy(where.x,where.y)
    },200)
}
TreeSearchAI.prototype.continueTurn=function(){
    var thisplayer = this
    thisplayer.game.lock=1
    var where = thisplayer.where()
    setTimeout(function(){
        thisplayer.game.lock=0
        if(where) thisplayer.game.putxy(where.x,where.y)
    },100)
}

/**
 * 获取下一步走法, 从预计算的走法序列中取
 */
TreeSearchAI.prototype.where=function(){
    if(this.way==undefined || this.way.length==0){
        this.way=[]
        this.negamax_count=0
        this.searchingPlayerId=this.playerId
        this.searchStartTime=Date.now()
        this.searchTimeout=false
        var search_depth=this.search_depth!=undefined?this.search_depth:this.SEARCH_DEPTH
        this.negamax(this.gameData,search_depth,-Infinity,Infinity)
    }
    var move=this.way.shift()
    // 兜底: 如果搜索未产生走法, 选任意可用边
    if(!move){
        move=this.getFallbackMove(this.gameData)
    }
    return move
}

TreeSearchAI.prototype.getFallbackMove=function(gameData){
    var game=this
    // 优先选能得分的边
    for(var jj=0;jj<2*gameData.ysize+1;jj++){
        for(var ii=0;ii<2*gameData.xsize+1;ii++){
            if(gameData.xy(ii,jj)==gameData.EDGE_NOW) return {x:ii,y:jj}
        }
    }
    // 选安全边
    for(var jj=0;jj<2*gameData.ysize+1;jj++){
        for(var ii=0;ii<2*gameData.xsize+1;ii++){
            if(gameData.xy(ii,jj)==gameData.EDGE_NOT) return {x:ii,y:jj}
        }
    }
    // 选任意未用边
    for(var jj=0;jj<2*gameData.ysize+1;jj++){
        for(var ii=0;ii<2*gameData.xsize+1;ii++){
            if(gameData.xy(ii,jj)==gameData.EDGE_WILL) return {x:ii,y:jj}
        }
    }
    return null
}

/**
 * Clone gameData and apply all moves except the last one, return new gameData.
 * The last move is applied separately in negamax to detect the result.
 */
TreeSearchAI.prototype.put=function(gameData,way){
    var newGameData=gameData.clone()
    for(var ii=0;ii<way.length-1;ii++){
        newGameData.putxy(way[ii].x,way[ii].y)
    }
    return newGameData
}

/**
 * Negamax with alpha-beta pruning.
 * depth counts opponent turns (decrements only on changeTurn, not on continueTurn).
 */
TreeSearchAI.prototype.negamax=function(gameData,depth,alpha,beta){
    this.negamax_count++
    // 时间限制检查
    if(this.searchTimeout || Date.now()-this.searchStartTime>this.SEARCH_TIME_LIMIT){
        this.searchTimeout=true
        return this.evaluate(gameData)
    }
    // Terminal check
    if(gameData.winnerId!=null){
        return gameData.winnerId==this.searchingPlayerId ? this.WIN_SCORE : this.LOSE_SCORE
    }
    // Leaf evaluation
    if(depth<=0) return this.evaluate(gameData)
    // Generate candidate move sequences
    var ways=this.gen(gameData)
    if(ways.length==0) return this.evaluate(gameData)
    // Move ordering: scoring moves first
    ways.sort(function(a,b){
        var sa=(a.length>1)?1:0, sb=(b.length>1)?1:0
        return sb-sa
    })
    var best=-Infinity
    for(var ii=0;way=ways[ii];ii++){
        var newGameData=this.put(gameData,way)
        var lastMove=way[way.length-1]
        var result=newGameData.putxy(lastMove.x,lastMove.y)
        var value
        if(result=='win'){
            value=newGameData.winnerId==this.searchingPlayerId ? this.WIN_SCORE : this.LOSE_SCORE
        } else if(result=='continueTurn'){
            // Same player continues, same depth
            value=this.negamax(newGameData,depth,alpha,beta)
        } else {
            // Opponent's turn, decrement depth
            value=-this.negamax(newGameData,depth-1,-beta,-alpha)
        }
        if(value>best){
            best=value
            this.way=way.slice()
            if(best>=this.WIN_SCORE) return this.WIN_SCORE
        }
        alpha=Math.max(best,alpha)
        if(alpha>=beta) break
    }
    return best
}

/**
 * Heuristic evaluation function.
 * Returns score from the searching player's perspective.
 */
TreeSearchAI.prototype.evaluate=function(gameData){
    var myScore=gameData.player[this.searchingPlayerId].score
    var oppScore=gameData.player[1-this.searchingPlayerId].score
    var scoreDiff=myScore-oppScore
    // Score difference is the most important factor
    var value=scoreDiff*100
    // EDGE_NOW difference: immediate scoring potential
    var nowDiff=gameData.edgeCount[gameData.EDGE_NOW]
    if(gameData.playerId!=this.searchingPlayerId) nowDiff=-nowDiff
    value+=nowDiff*10
    // Connected region danger: large regions are dangerous
    var danger=0
    for(var idx in gameData.connectedRegion){
        var region=gameData.connectedRegion[idx]
        if(!region) continue
        var len=region.block.length
        if(len>=4) danger+=len*2
    }
    value-=danger
    // Initiative bonus
    if(gameData.playerId==this.searchingPlayerId) value+=1
    return value
}

/**
 * Generate candidate move sequences.
 * Returns Array of ways, where each way is an Array of {x,y} moves.
 * When scoring moves exist, returns complete turn sequences.
 * When no scoring moves, returns individual safe/risky edges.
 */
TreeSearchAI.prototype.gen=function(gameData){
    var game=this
    if(gameData.edgeCount[gameData.EDGE_NOW]>0){
        // Has scoring moves: generate all complete turn sequences
        return game.genScoringSequences(gameData,[])
    }
    // No scoring moves
    if(gameData.edgeCount[gameData.EDGE_NOT]>0){
        // Safe edges available
        var ways=[]
        var count=0
        for(var jj=0;jj<2*gameData.ysize+1;jj++){
            for(var ii=0;ii<2*gameData.xsize+1;ii++){
                if(gameData.xy(ii,jj)==gameData.EDGE_NOT){
                    ways.push([{x:ii,y:jj}])
                    count++
                    if(count>=15) return ways
                }
            }
        }
        return ways
    }
    // Only EDGE_WILL: forced giveaway, pick from min region
    var region=gameData.getMinConnectedRegion()
    if(!region) return []
    return [[gameData.getOneEdgeFromRegion(region)]]
}

/**
 * Recursively generate all complete turn sequences starting with scoring moves.
 * Returns Array of ways (each way is an Array of {x,y}).
 */
TreeSearchAI.prototype.genScoringSequences=function(gameData,currentWay){
    var sequences=[]
    for(var jj=0;jj<2*gameData.ysize+1;jj++){
        for(var ii=0;ii<2*gameData.xsize+1;ii++){
            if(gameData.xy(ii,jj)!=gameData.EDGE_NOW) continue
            var testGameData=gameData.clone()
            var result=testGameData.putxy(ii,jj)
            var newWay=currentWay.concat([{x:ii,y:jj}])
            if(result=='win'){
                sequences.push(newWay)
            } else if(result=='continueTurn'){
                var continuations=this.genScoringSequences(testGameData,newWay)
                for(var kk=0;kk<continuations.length;kk++){
                    sequences.push(continuations[kk])
                }
            } else {
                sequences.push(newWay)
            }
        }
    }
    return sequences
}

/**
 * Strategic move selection for forced giveaway situations.
 * Returns a single {x,y} move.
 */
TreeSearchAI.prototype.tryKeepOffensive=function(gameData){
    var eatOne=gameData.getOneEdgeFromRegionIndex(gameData.scoreRegion[0])
    // Last region: just eat it
    if(gameData.regionNum==1) return eatOne
    // Classify regions by size
    var regions={}
    for(var ii in gameData.connectedRegion){
        var region=gameData.connectedRegion[ii]
        if(!region) continue
        var len=region.block.length
        regions[len]=regions[len]||[]
        regions[len].push(region.index)
    }
    // Single block: safe to give
    if(regions[1]){
        for(var ii=0;ii<regions[1].length;ii++){
            var regionIndex=regions[1][ii]
            if(gameData.scoreRegion.indexOf(regionIndex)!==-1)
                return gameData.getOneEdgeFromRegionIndex(regionIndex)
        }
    }
    // Two blocks with other scoring regions: safe to give
    if(regions[2] && gameData.scoreRegion.length>1){
        for(var ii=0;ii<regions[2].length;ii++){
            var regionIndex=regions[2][ii]
            if(gameData.scoreRegion.indexOf(regionIndex)!==-1)
                return gameData.getOneEdgeFromRegionIndex(regionIndex)
        }
    }
    // Three blocks with other scoring regions: still safe
    if(regions[3] && gameData.scoreRegion.length>1){
        for(var ii=0;ii<regions[3].length;ii++){
            var regionIndex=regions[3][ii]
            if(gameData.scoreRegion.indexOf(regionIndex)!==-1)
                return gameData.getOneEdgeFromRegionIndex(regionIndex)
        }
    }
    // Multiple scoring regions: eat large rings first (dangerous)
    if(gameData.scoreRegion.length>2){
        for(var ii in gameData.scoreRegion){
            var region=gameData.connectedRegion[gameData.scoreRegion[ii]]
            if(region.isRing && region.block.length>4)
                return gameData.getOneEdgeFromRegion(region)
        }
        return eatOne
    }
    // Two regions, second is a large ring
    if(gameData.scoreRegion.length===2){
        var r1=gameData.connectedRegion[gameData.scoreRegion[0]]
        var r2=gameData.connectedRegion[gameData.scoreRegion[1]]
        if(r2.isRing && r2.block.length>4)
            return gameData.getOneEdgeFromRegionIndex(gameData.scoreRegion[1])
        if(r2.isRing && r2.block.length<=4)
            return gameData.getOneEdgeFromRegionIndex(gameData.scoreRegion[1])
        return eatOne
    }
    // Single scoring region
    var region=gameData.connectedRegion[gameData.scoreRegion[0]]
    // Large ring (>4): dangerous, eat immediately
    if(region.isRing && region.block.length>4) return eatOne
    // Large chain (>=4): eat down to 2 remaining, then sacrifice
    if(!region.isRing && region.block.length>=3) return eatOne
    // Small ring (4): safe to give, maintain initiative
    if(region.isRing && region.block.length===4){
        var stack=region.block
        return {x:(stack[1].x+stack[2].x)/2, y:(stack[1].y+stack[2].y)/2}
    }
    // Short chain (2-3): safe to give, maintain initiative
    var stack=region.block
    var p1=1
    if(gameData.xy(stack[0].x,stack[0].y)!=gameData.SCORE_3) p1=0
    var directions=[{x:0,y:-1},{x:1,y:0},{x:0,y:1},{x:-1,y:0}]
    for(var ii=0,d;d=directions[ii];ii++){
        var xx=stack[p1].x+d.x, yy=stack[p1].y+d.y
        var xxx=stack[p1].x+2*d.x, yyy=stack[p1].y+2*d.y
        if(gameData.xy(xx,yy)!=gameData.EDGE_USED && gameData.xy(xxx,yyy)=='out range')
            return {x:xx,y:yy}
    }
    return eatOne
}
